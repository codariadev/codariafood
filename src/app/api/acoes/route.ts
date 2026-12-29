import { NextRequest, NextResponse } from "next/server";
import { conferirSenha, criarComanda, criarSessao, db, derrubarSessoesDoUsuario, fazerBackup, dentroDoLimitePublico, estado, garcomPorPin, hashPin, modoDemo, hashSenha, marcarCheckoutComanda, origemRequisicao, pinsDeFabrica, regenerarComanda, registrar, renovarSessaoSePreciso, resumoTurno, tokenDaComanda, tokenDaRequisicao, turnoAberto, usuarioDaRequisicao, Papel, Comanda } from "@/lib/db";
import QRCode from "qrcode";
import { normalizarLogin, somenteDigitos } from "@/lib/telefone";
import { avisar } from "@/lib/eventos";
import { aguardandoNome, estaComanda, nomeComanda, referenciaComanda } from "@/lib/rotulos";
import { agendarSincronia, agendarSincroniaAposAcao, comecarDoZeroNaNuvem, enderecoValido, listarCopiasDaNuvem, marcarAguardandoRestauracaoSeCaixaNovo, restaurarDaNuvem, restaurarDasTabelas, sincronizarAgora } from "@/lib/sincronia";
import { assinaturaAtual, bloqueioAssinatura } from "@/lib/assinatura";
import { agendarPagamentos, conferirPagamentos, criarCobrancaMensalidade, pagamentosConfigurado } from "@/lib/pagamentos";

agendarSincronia();
agendarPagamentos();

const erro = (mensagem: string, status = 400) => NextResponse.json({ erro: mensagem }, { status });
const texto = (v: unknown, max = 80) => String(v || "").trim().slice(0, max);
const inteiro = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

const FORMAS_PAGAMENTO = ["dinheiro", "cartao", "cartao_credito", "cartao_debito", "pix"];
function validarFormasPagamento(brutas: unknown, total: number, opcoes: { recebidoPodeFaltar?: boolean } = {}) {
  if (total === 0) return { formas: [] as { forma: string; valor_centavos: number; recebido_centavos: number | null }[] };
  if (!Array.isArray(brutas) || !brutas.length) return { erro: "Informe o modo de pagamento, igual ao PDV: dinheiro, cartão ou Pix, com o valor de cada parte" };
  const formas: { forma: string; valor_centavos: number; recebido_centavos: number | null }[] = [];
  for (const parte of brutas.slice(0, 10)) {
    const forma = texto((parte as any)?.forma, 20);
    const valor = inteiro((parte as any)?.valor_centavos, 0, 100000000);
    if (!FORMAS_PAGAMENTO.includes(forma)) return { erro: "Forma de pagamento inválida" };
    if (valor === null) return { erro: "Informe o valor de cada forma de pagamento" };
    if (valor === 0) continue;
    let recebido: number | null = null;
    if (forma === "dinheiro") {
      const bruto = (parte as any)?.recebido_centavos;
      recebido = bruto === undefined || bruto === null ? valor : inteiro(bruto, 0, 100000000);
      if (recebido === null) return { erro: "Informe o valor recebido em dinheiro" };
      if (!opcoes.recebidoPodeFaltar && recebido < valor) return { erro: "Valor recebido em dinheiro menor que a parte em dinheiro" };
    }
    const existente = formas.find((f) => f.forma === forma);
    if (existente) { existente.valor_centavos += valor; if (recebido !== null) existente.recebido_centavos = (existente.recebido_centavos || 0) + recebido; }
    else formas.push({ forma, valor_centavos: valor, recebido_centavos: recebido });
  }
  const soma = formas.reduce((t, f) => t + f.valor_centavos, 0);
  if (soma !== total) return { erro: soma < total ? `Faltam ${total - soma} centavos para fechar o pagamento` : "As formas de pagamento passam do total do checkout" };
  return { formas };
}
const rotuloForma = (forma: string) => ({ dinheiro: "dinheiro", cartao: "cartão", cartao_credito: "cartão de crédito", cartao_debito: "cartão de débito", pix: "Pix" } as Record<string, string>)[forma] || forma;
const descreverFormas = (formas: { forma: string; valor_centavos: number; recebido_centavos: number | null }[]) => formas.map((f) => `${rotuloForma(f.forma)} ${f.valor_centavos} centavos${f.forma === "dinheiro" && f.recebido_centavos !== null ? ` (recebido ${f.recebido_centavos})` : ""}`).join(", ");
function totalDaMesa(mesa: any) {
  const base = db.prepare("SELECT COALESCE(SUM(total_centavos),0) AS total, COUNT(*) AS pedidos FROM pedidos WHERE mesa_numero=? AND feito_em>=?").get(mesa.numero, mesa.aberta_em) as { total: number; pedidos: number };
  const taxaEntrega = mesa.taxa_entrega_centavos || 0;
  const couvert = (mesa.couvert_pessoas || 0) * (mesa.couvert_valor_centavos || 0);
  return { subtotal: base.total, pedidos: base.pedidos, taxaEntrega, couvert, total: base.total + taxaEntrega + couvert };
}
function gravarPagamentoCheckout(mesa: any, usuario: { id: number }, agoraIso: string, formas: { forma: string; valor_centavos: number; recebido_centavos: number | null }[], info: ReturnType<typeof totalDaMesa>) {
  const parteDinheiro = formas.find((f) => f.forma === "dinheiro");
  const recebido = parteDinheiro ? parteDinheiro.recebido_centavos : null;
  const troco = parteDinheiro ? (parteDinheiro.recebido_centavos || 0) - parteDinheiro.valor_centavos : null;
  const forma = formas.length === 0 ? "sem_pagamento" : formas.length === 1 ? formas[0].forma : "misto";
  let pagamentoId = 0;
  db.exec("BEGIN IMMEDIATE");
  try {
    const jaGravado = mesa.comanda_id ? db.prepare("SELECT id FROM pagamentos WHERE comanda_id=? ORDER BY id LIMIT 1").get(mesa.comanda_id) as { id: number } | undefined : undefined;
    if (jaGravado) pagamentoId = jaGravado.id;
    else {
      const turno = turnoAberto();
      const rp = db.prepare("INSERT INTO pagamentos(mesa_numero,comanda_id,subtotal_centavos,desconto_centavos,acrescimo_centavos,total_centavos,forma,recebido_centavos,troco_centavos,itens_adicionados,usuario_id,criado_em,turno_id,taxa_entrega_centavos,couvert_centavos) VALUES(?,?,?,0,0,?,?,?,?, '[]',?,?,?,?,?)")
        .run(mesa.numero, mesa.comanda_id ?? null, info.subtotal, info.total, forma, recebido, troco, usuario.id, agoraIso, turno?.id ?? null, info.taxaEntrega, info.couvert);
      pagamentoId = Number(rp.lastInsertRowid);
      for (const parte of formas) db.prepare("INSERT INTO pagamentos_formas(pagamento_id,forma,valor_centavos,recebido_centavos) VALUES(?,?,?,?)").run(pagamentoId, parte.forma, parte.valor_centavos, parte.recebido_centavos);
    }
    marcarCheckoutComanda(mesa.comanda_id ?? null, agoraIso);
    db.prepare("UPDATE mesas SET estado='limpeza',checkout_por=COALESCE(checkout_por,?),checkout_em=COALESCE(checkout_em,?),checkout_total_centavos=?,checkout_confirmado_por=?,checkout_confirmado_em=?,aguardando_pagamento_pdv=0,chamado_garcom_em=NULL,checkout_formas_json='[]' WHERE numero=?")
      .run(usuario.id, agoraIso, info.total, usuario.id, agoraIso, mesa.numero);
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  return { pagamentoId, forma, recebido, troco };
}
function conferirOuDefinirSenhaMestre(req: NextRequest, corpo: any, usuarioId: number, acaoDescricao: string) {
  const hashMestre = (db.prepare("SELECT valor FROM configuracoes WHERE chave='senha_mestre_hash'").get() as { valor: string } | undefined)?.valor || "";
  if (!dentroDoLimitePublico(`senha-mestre:${origemRequisicao(req)}:${usuarioId}`, 20, 60000)) return { erro: "Muitas tentativas de senha mestre. Espere um minuto e tente de novo.", status: 429 };
  if (hashMestre) {
    if (!conferirSenha(String(corpo.senha_mestre || ""), hashMestre)) return { erro: `${acaoDescricao} só com a senha mestre da Codaria. Nada foi alterado.`, status: 403 };
    return { definida: true };
  }
  const nova = String(corpo.nova_senha_mestre || "");
  if (nova.length < 8) return { erro: `Este caixa ainda não tem senha mestre da Codaria: defina uma com pelo menos 8 caracteres para ${acaoDescricao.toLowerCase()}. Nada foi alterado.`, status: 403 };
  db.prepare("INSERT INTO configuracoes(chave,valor) VALUES('senha_mestre_hash',?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(hashSenha(nova));
  registrar("senha_mestre_definida", usuarioId, "Senha mestre da Codaria definida neste caixa; suporte e restauração passam a exigir ela");
  return { definida: true, definidaAgora: true };
}

export async function POST(req: NextRequest) {
  const usuarioPainel = usuarioDaRequisicao(req);
  if (!usuarioPainel) return erro("Faça login", 401);
  let usuario = usuarioPainel;
  const corpo = await req.json().catch(() => ({}));
  const acao = texto(corpo.acao, 40);
  const painelGarcom = usuarioPainel.metodo === "ponto_fixo";
  if (painelGarcom) {
    const comPin = ["criar_pedido", "entregar_pedido", "abrir_mesa", "liberar_mesa", "checkout_mesa", "entrega_estado"];
    const semPin = ["mostrar_comanda"];
    if (!comPin.includes(acao) && !semPin.includes(acao)) return erro("No painel sem garçom logado, isso precisa de login de verdade", 403);
    if (comPin.includes(acao)) {
      if (!dentroDoLimitePublico(`pin-painel:${origemRequisicao(req)}`, 60, 60000)) return NextResponse.json({ erro: "Muitas tentativas de PIN. Espere um minuto e tente de novo.", precisa_pin: true }, { status: 429 });
      if (modoDemo()) {
        const garcom = garcomPorPin(texto(corpo.pin_garcom, 8));
        if (!garcom) return NextResponse.json({ erro: "PIN do garçom não reconhecido. Confira e tente de novo.", precisa_pin: true }, { status: 401 });
        usuario = garcom;
      } else {
        const loginGarcom = normalizarLogin(texto(corpo.login_garcom, 80));
        const senhaGarcom = String(corpo.senha_garcom || "");
        const candidato = loginGarcom ? db.prepare("SELECT id,nome,papel,ativo,senha_hash FROM usuarios WHERE ativo=1 AND lower(login)=?").get(loginGarcom) as any : null;
        if (!candidato || candidato.papel !== "garcom" || !conferirSenha(senhaGarcom, candidato.senha_hash)) {
          return NextResponse.json({ erro: "Identifique-se com seu usuário e senha de garçom para confirmar. Confira e tente de novo.", precisa_pin: true }, { status: 401 });
        }
        usuario = { id: candidato.id, nome: candidato.nome, papel: candidato.papel, ativo: candidato.ativo };
      }
    }
  }
  if (usuarioPainel.metodo === "cozinha_derivada" && !["iniciar_preparo", "finalizar_pedido"].includes(acao)) return erro("Esta janela é só da cozinha: ver a fila, preparar e finalizar", 403);
  let respostaExtra: Record<string, unknown> = {};
  const somenteDono = ["salvar_area", "salvar_categoria", "salvar_item", "excluir_item", "salvar_usuario", "salvar_config", "marcar_repasse_pago", "salvar_despesa", "pagar_despesa", "excluir_despesa", "backup_agora", "sincronizar_agora", "listar_copias_nuvem", "restaurar_nuvem", "restaurar_tabelas_nuvem", "sincronia_comecar_do_zero", "pagamentos_criar_cobranca", "pagamentos_conferir", "verificar_senha_mestre"];
  if (somenteDono.includes(acao) && usuario.papel !== "dono") return erro("Só o dono pode fazer isso", 403);
  if (["abrir_mesa", "criar_pedido", "abrir_turno"].includes(acao)) {
    const bloqueio = bloqueioAssinatura();
    if (bloqueio) return erro(bloqueio, 402);
  }

  const guardarConflito = (numero: number, clienteUuid: string | null, feitoEm: string, motivo: string) => {
    const itensBrutos = Array.isArray(corpo.itens) ? corpo.itens.slice(0, 50).map((linha: any) => ({
      item_id: inteiro(linha?.item_id, 1, 999999),
      nome: texto(linha?.nome, 80),
      preco_centavos: inteiro(linha?.preco_centavos, 0, 99999999) ?? 0,
      quantidade: inteiro(linha?.quantidade, 1, 99) ?? 1,
      opcionais: Array.isArray(linha?.opcionais) ? linha.opcionais.map((v: unknown) => texto(v, 60)).filter(Boolean) : [],
      retiradas: Array.isArray(linha?.retiradas) ? linha.retiradas.map((v: unknown) => texto(v, 60)).filter(Boolean) : [],
      observacao: texto(linha?.observacao, 160),
    })) : [];
    const uuid = clienteUuid || `conflito-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    db.prepare("INSERT OR IGNORE INTO pedidos_conflito(cliente_uuid,mesa_numero,garcom_id,garcom_nome,itens,feito_em,motivo,criado_em) VALUES(?,?,?,?,?,?,?,?)")
      .run(uuid, numero, usuario.id, usuario.nome, JSON.stringify(itensBrutos), feitoEm, motivo, new Date().toISOString());
    const conflito = db.prepare("SELECT id FROM pedidos_conflito WHERE cliente_uuid=?").get(uuid) as { id: number };
    registrar("pedido_conflito", usuario.id, `Pedido da fila offline ${referenciaComanda(numero)} foi para decisão do caixa: ${motivo}`);
    avisar("pedido_conflito", usuario.nome);
    return NextResponse.json({ ...estado(usuarioPainel), ...(usuarioPainel.papel === "dono" ? { assinatura: assinaturaAtual() } : {}), conflito: true, conflito_id: conflito.id, motivo_conflito: motivo });
  };

  try {
    if (acao === "salvar_area") {
      const id = inteiro(corpo.id, 1, 999999);
      const nome = texto(corpo.nome, 40);
      const inicial = inteiro(corpo.numero_inicial, 1, 9999);
      const quantidade = inteiro(corpo.quantidade, 0, 500);
      const ativa = quantidade === 0 || corpo.ativa === false || corpo.ativa === 0 || corpo.ativa === "nao" ? 0 : 1;
      if (!id || !nome || inicial === null || quantidade === null) return erro("Confira nome, número inicial e quantidade de mesas");
      const numeros = Array.from({ length: quantidade }, (_, i) => inicial + i);
      const conflito = db.prepare("SELECT numero FROM mesas WHERE area_id<>? AND numero IN (" + numeros.map(() => "?").join(",") + ") LIMIT 1").get(id, ...numeros) as { numero: number } | undefined;
      if (conflito) return erro(`A mesa ${conflito.numero} já existe em outra área`);
      const abertasFora = db.prepare("SELECT numero FROM mesas WHERE area_id=? AND estado<>'livre'").all(id) as { numero: number }[];
      const removida = abertasFora.find((m) => !numeros.includes(m.numero));
      if (removida) return erro(`A mesa ${removida.numero} está aberta e não pode sair da configuração`);
      if (!ativa && abertasFora.length) return erro(`Não dá para desligar a área ${nome}: mesa(s) ${abertasFora.map((m) => m.numero).join(", ")} aberta(s). Feche antes de desligar.`);
      const outrasAtivas = db.prepare("SELECT COUNT(*) AS total FROM areas WHERE id<>? AND ativa=1 AND quantidade>0 AND nome NOT IN ('Balcão / retirada','Entrega')").get(id) as { total: number };
      if (!ativa && !outrasAtivas.total) return erro("Pelo menos uma área de mesas precisa ficar ligada com mesas");
      db.exec("BEGIN");
      try {
        db.prepare("UPDATE areas SET nome=?,numero_inicial=?,quantidade=?,ativa=? WHERE id=?").run(nome, inicial, quantidade, ativa, id);
        db.prepare("DELETE FROM mesas WHERE area_id=? AND estado='livre'").run(id);
        for (const numero of numeros) db.prepare("INSERT OR IGNORE INTO mesas(area_id,numero) VALUES(?,?)").run(id, numero);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      registrar("area_alterada", usuario.id, quantidade === 0 ? `${nome}: quantidade 0, nenhuma mesa gerada nesta área` : ativa ? `${nome}: mesas ${inicial} a ${inicial + quantidade - 1}` : `${nome}: área desligada, mesas guardadas sem aparecer na operação`);
    } else if (acao === "salvar_categoria") {
      const nome = texto(corpo.nome, 40);
      if (!nome) return erro("Informe o nome da categoria");
      const existente = db.prepare("SELECT id,nome FROM categorias WHERE lower(trim(nome))=lower(trim(?)) ORDER BY id LIMIT 1").get(nome) as { id: number; nome: string } | undefined;
      if (!existente) {
        db.prepare("INSERT INTO categorias(nome,ordem) VALUES(?,(SELECT COALESCE(MAX(ordem),-1)+1 FROM categorias))").run(nome);
        registrar("categoria_criada", usuario.id, nome);
      }
    } else if (acao === "salvar_item") {
      const id = inteiro(corpo.id, 0, 999999);
      const categoriaId = inteiro(corpo.categoria_id, 1, 999999);
      const nome = texto(corpo.nome, 80);
      const preco = inteiro(corpo.preco_centavos, 1, 10000000);
      if (id === null || !categoriaId || !nome || preco === null) return erro("Confira categoria, nome e preço do item");
      const opcionais = texto(corpo.opcionais, 300);
      const retiradas = texto(corpo.retiradas, 300);
      const estoqueBruto = corpo.estoque_quantidade;
      const estoque = estoqueBruto === null || estoqueBruto === undefined || estoqueBruto === "" ? null : inteiro(estoqueBruto, 0, 1000000);
      const estoqueMinimo = inteiro(corpo.estoque_minimo ?? 0, 0, 1000000);
      if ((estoqueBruto !== null && estoqueBruto !== undefined && estoqueBruto !== "" && estoque === null) || estoqueMinimo === null) return erro("Estoque deve ser uma quantidade válida ou ficar vazio para não controlar");
      const vaiCozinha = corpo.vai_cozinha === "nao" || corpo.vai_cozinha === false || corpo.vai_cozinha === 0 ? 0 : 1;
      const existente = id === 0 ? db.prepare("SELECT id FROM itens WHERE categoria_id=? AND ativo=1 AND lower(trim(nome))=lower(trim(?)) ORDER BY id LIMIT 1").get(categoriaId, nome) as { id: number } | undefined : undefined;
      if (id > 0) db.prepare("UPDATE itens SET categoria_id=?,nome=?,preco_centavos=?,opcionais=?,retiradas=?,estoque_quantidade=?,estoque_minimo=?,vai_cozinha=? WHERE id=?").run(categoriaId, nome, preco, opcionais, retiradas, estoque, estoqueMinimo, vaiCozinha, id);
      else if (existente) db.prepare("UPDATE itens SET nome=?,preco_centavos=?,opcionais=?,retiradas=?,estoque_quantidade=?,estoque_minimo=?,vai_cozinha=? WHERE id=?").run(nome, preco, opcionais, retiradas, estoque, estoqueMinimo, vaiCozinha, existente.id);
      else db.prepare("INSERT INTO itens(categoria_id,nome,preco_centavos,opcionais,retiradas,estoque_quantidade,estoque_minimo,vai_cozinha) VALUES(?,?,?,?,?,?,?,?)").run(categoriaId, nome, preco, opcionais, retiradas, estoque, estoqueMinimo, vaiCozinha);
      registrar("item_salvo", usuario.id, nome);
    } else if (acao === "excluir_item") {
      const id = inteiro(corpo.id, 1, 999999);
      if (!id) return erro("Item inválido");
      db.prepare("UPDATE itens SET ativo=0 WHERE id=?").run(id);
      registrar("item_excluido", usuario.id, `Item ${id}`);
    } else if (acao === "salvar_usuario") {
      const id = inteiro(corpo.id, 0, 999999);
      const nome = texto(corpo.nome, 60);
      const papel = texto(corpo.papel, 20) as Papel;
      const pin = texto(corpo.pin, 8);
      const login = normalizarLogin(texto(corpo.login, 60));
      const senha = String(corpo.senha || "");
      const ativo = corpo.ativo === false ? 0 : 1;
      const pontoFixo = papel === "garcom" && corpo.ponto_fixo === true ? 1 : 0;
      if (login && !/^[a-z0-9@._+-]{3,60}$/.test(login)) return erro("Identificador deve ser e-mail, apelido ou celular, sem espaço");
      if (senha && senha.length < 6) return erro("Senha deve ter pelo menos 6 caracteres");
      if (senha && !login && id === 0) return erro("Informe o usuário para cadastrar a senha");
      if (login) {
        const donoLogin = db.prepare("SELECT id FROM usuarios WHERE lower(login)=? AND id<>?").get(login, id) as { id: number } | undefined;
        if (donoLogin) return erro("Este usuário já é de outra pessoa");
      }
      if (id === null || !nome || !["dono", "recepcionista", "cozinha", "garcom"].includes(papel)) return erro("Confira nome e função");
      if (id === usuario.id && (!ativo || papel !== "dono")) return erro("Você não pode desativar nem rebaixar o próprio login de dono");
      if (id > 0 && (!ativo || papel !== "dono")) {
        const atual = db.prepare("SELECT papel,ativo FROM usuarios WHERE id=?").get(id) as { papel: string; ativo: number } | undefined;
        if (atual?.papel === "dono" && atual.ativo) {
          const donosAtivos = (db.prepare("SELECT COUNT(*) AS total FROM usuarios WHERE papel='dono' AND ativo=1").get() as { total: number }).total;
          if (donosAtivos <= 1) return erro("Não dá para remover o último dono ativo do restaurante");
        }
      }
      const outros = db.prepare("SELECT id,pin_hash FROM usuarios WHERE ativo=1 AND id<>?").all(id) as { id: number; pin_hash: string }[];
      const { conferirPin } = await import("@/lib/db");
      if (pin && outros.some((u) => conferirPin(pin, u.pin_hash))) return erro("Este PIN já é de outra pessoa; cada login precisa de PIN próprio");
      if (id > 0) {
        if (pin && !/^\d{4,8}$/.test(pin)) return erro("PIN deve ter de 4 a 8 números");
        const atualLogin = db.prepare("SELECT login,senha_hash,origem_crm FROM usuarios WHERE id=?").get(id) as { login: string | null; senha_hash: string | null; origem_crm: number } | undefined;
        if (atualLogin?.origem_crm && (senha || (login && login !== (atualLogin.login || "").toLowerCase()) || papel !== "dono" || !ativo)) {
          return erro("O login do dono é gerenciado no CRM da Codaria: e-mail e senha mudam no Admin CodariaFood, não em Equipe. Nada foi alterado.");
        }
        if (senha && !login && !atualLogin?.login) return erro("Informe o usuário para cadastrar a senha");
        db.prepare("UPDATE usuarios SET nome=?,papel=?,ativo=?,login=?,ponto_fixo=? WHERE id=?").run(nome, papel, ativo, login || atualLogin?.login || null, pontoFixo, id);
        if (pin) db.prepare("UPDATE usuarios SET pin_hash=?,pin_padrao=? WHERE id=?").run(hashPin(pin), pinsDeFabrica.includes(pin) ? 1 : 0, id);
        if (senha) db.prepare("UPDATE usuarios SET senha_hash=? WHERE id=?").run(hashSenha(senha), id);
        if (pin || senha || !ativo) {
          derrubarSessoesDoUsuario(id);
          if (id === usuarioPainel.id && ativo) respostaExtra = { sessao_token: criarSessao({ id, nome, papel, ativo }, usuarioPainel.metodo || "senha") };
        }
      } else {
        if (!modoDemo() && (!login || !senha)) return erro("Em produção, a equipe entra com credencial própria: informe usuário e senha para esta pessoa");
        if (pin && !/^\d{4,8}$/.test(pin)) return erro("PIN deve ter de 4 a 8 números");
        if (modoDemo() && !pin) return erro("PIN deve ter de 4 a 8 números");
        const pinEfetivo = pin || Array.from({ length: 24 }, () => Math.floor(Math.random() * 10)).join("");
        db.prepare("INSERT INTO usuarios(nome,papel,pin_hash,ativo,criado_em,login,senha_hash,ponto_fixo,pin_padrao) VALUES(?,?,?,?,?,?,?,?,?)").run(nome, papel, hashPin(pinEfetivo), ativo, new Date().toISOString(), login || null, senha ? hashSenha(senha) : null, pontoFixo, pinsDeFabrica.includes(pinEfetivo) ? 1 : 0);
      }
      registrar("usuario_salvo", usuario.id, `${nome} (${papel})`);
    } else if (acao === "salvar_config") {
      const hashMestre = (db.prepare("SELECT valor FROM configuracoes WHERE chave='senha_mestre_hash'").get() as { valor: string } | undefined)?.valor || "";
      const senhaMestre = String(corpo.senha_mestre || "");
      const novaSenhaMestre = String(corpo.nova_senha_mestre || "");
      const cfgEnviada = (corpo.config || {}) as Record<string, unknown>;
      const atualCfg = (chave: string) => (db.prepare("SELECT valor FROM configuracoes WHERE chave=?").get(chave) as { valor: string } | undefined)?.valor || "";
      const mexeSensivel = ("sincronia_ativa" in cfgEnviada && texto(cfgEnviada.sincronia_ativa, 40) !== (atualCfg("sincronia_ativa") || "nao"))
        || ("sincronia_endereco" in cfgEnviada && texto(cfgEnviada.sincronia_endereco, 500).replace(/\/+$/, "") !== (process.env.CODARIAFOOD_SINCRONIA_URL || atualCfg("sincronia_endereco")))
        || Boolean(String(cfgEnviada.sincronia_chave || "").trim())
        || ("pagamentos_endereco" in cfgEnviada && texto(cfgEnviada.pagamentos_endereco, 500).replace(/\/+$/, "") !== (process.env.CODARIA_PAGAMENTOS_URL || atualCfg("pagamentos_endereco")))
        || Boolean(String(cfgEnviada.pagamentos_chave || "").trim());
      if (novaSenhaMestre && novaSenhaMestre.length < 8) return erro("A senha mestre deve ter pelo menos 8 caracteres");
      if (hashMestre && (mexeSensivel || novaSenhaMestre)) {
        if (!dentroDoLimitePublico(`senha-mestre:${origemRequisicao(req)}:${usuario.id}`, 20, 60000)) return erro("Muitas tentativas de senha mestre. Espere um minuto e tente de novo.", 429);
        if (!conferirSenha(senhaMestre, hashMestre)) return erro("Esta configuração só muda com a senha mestre da Codaria. Nada foi alterado.", 403);
      }
      if (!hashMestre && mexeSensivel && !novaSenhaMestre) return erro("Defina a senha mestre da Codaria ao colocar o código: é ela que protege esta configuração depois.", 403);
      const gravarConfig: [string, string][] = [];
      if (novaSenhaMestre) gravarConfig.push(["senha_mestre_hash", hashSenha(novaSenhaMestre)]);
      const permitidas: Record<string, string[]> = {
        pagamento_modo: ["caixa", "mesa"],
        repasse_modo: ["compartilhado", "quem_abriu", "quem_entregou"],
        repasse_base: ["pedido", "mesa", "turno"],
        notificar: ["garcom", "pdv", "garcom_e_pdv"],
        som_cozinha_novo: ["sim", "nao"],
        som_cozinha_intensidade: ["normal", "forte", "forte_repetindo"],
        som_pronto_garcom: ["sim", "nao"],
        som_pronto_pdv: ["sim", "nao"],
        impressora_pedidos: ["sim", "nao"],
        impressora_fechamento: ["sim", "nao"],
        fechamento_garcom: ["sim", "nao"],
        bloqueio_estoque: ["sim", "nao"],
        controla_estoque: ["sim", "nao"],
        login_todos: ["sim", "nao"],
        acesso_garcom: ["texto_senha", "pin_fixo"],
        backup_automatico: ["sim", "nao"],
        sincronia_ativa: ["sim", "nao"],
        primeiro_uso_concluido: ["sim", "nao"],
        self_service_ativo: ["sim", "nao"],
      };
      const numericas: Record<string, [number, number]> = {
        repasse_percentual: [0, 100],
        cooldown_minutos: [0, 240],
        cooldown_teto_mesas: [0, 100],
        taxa_entrega_centavos: [0, 100000],
        backup_retencao_dias: [1, 365],
      };
      for (const [chave, valor] of Object.entries(corpo.config || {})) {
        if (chave === "backup_pasta") {
          const pasta = texto(valor, 300);
          gravarConfig.push([chave, pasta]);
          continue;
        }
        if (["sincronia_tem_chave", "pagamentos_tem_chave", "pagamentos_configurada", "senha_mestre_definida"].includes(chave)) continue;
        if (chave.startsWith("logs_") || chave.startsWith("assinatura_")) continue;
        if (chave.startsWith("sincronia_") && !["sincronia_ativa", "sincronia_endereco", "sincronia_chave"].includes(chave)) continue;
        if (chave.startsWith("pagamentos_") && !["pagamentos_endereco", "pagamentos_chave"].includes(chave)) continue;
        if (chave === "pagamentos_endereco") {
          const endereco = texto(valor, 500).replace(/\/+$/, "");
          if (endereco && !enderecoValido(endereco)) return erro("Informe o endereço da cobrança da Codaria começando com https://");
          gravarConfig.push([chave, endereco]);
          continue;
        }
        if (chave === "pagamentos_chave") {
          const chaveAcesso = String(valor || "").trim().slice(0, 300);
          if (chaveAcesso) gravarConfig.push([chave, chaveAcesso]);
          continue;
        }
        if (chave === "sincronia_endereco") {
          const endereco = texto(valor, 500).replace(/\/+$/, "");
          if (endereco && !enderecoValido(endereco)) return erro("Informe o endereço da sincronia começando com https://");
          gravarConfig.push([chave, endereco]);
          continue;
        }
        if (chave === "sincronia_chave") {
          const chaveAcesso = String(valor || "").trim().slice(0, 300);
          if (chaveAcesso) gravarConfig.push([chave, chaveAcesso]);
          continue;
        }
        if (chave === "url_apk_garcom") {
          const url = texto(valor, 500);
          if (url && !/^https?:\/\/[^\s]+$/i.test(url)) return erro("Informe o endereço completo do arquivo do app, começando com https://");
          gravarConfig.push([chave, url]);
          continue;
        }
        if (chave === "nome_estabelecimento") {
          const nome = texto(valor, 60);
          if (!nome) return erro("Informe o nome do estabelecimento");
          gravarConfig.push([chave, nome]);
          continue;
        }
        const v = texto(valor, 40);
        if (permitidas[chave] && !permitidas[chave].includes(v)) return erro(`Valor inválido em ${chave}`);
        if (numericas[chave]) {
          const n = inteiro(v, numericas[chave][0], numericas[chave][1]);
          if (n === null) return erro(`Valor inválido em ${chave}`);
        }
        if (!permitidas[chave] && !numericas[chave]) return erro(`Configuração desconhecida: ${chave}`);
        gravarConfig.push([chave, v]);
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        const gravar = db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor");
        for (const [chave, valor] of gravarConfig) gravar.run(chave, valor);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      if (gravarConfig.some(([chave]) => chave === "sincronia_chave")) marcarAguardandoRestauracaoSeCaixaNovo();
      registrar("config_alterada", usuario.id, "Configurações do estabelecimento atualizadas");
    } else if (acao === "verificar_senha_mestre") {
      const conferencia = conferirOuDefinirSenhaMestre(req, corpo, usuario.id, "Abrir o suporte");
      if (conferencia.erro) return erro(conferencia.erro, conferencia.status || 403);
      respostaExtra = { suporte_liberado: true, senha_mestre_definida: true };
    } else if (acao === "backup_agora") {
      const destino = fazerBackup(true);
      respostaExtra = { backup: destino };
    } else if (acao === "sincronizar_agora") {
      respostaExtra = { sincronia_resultado: await sincronizarAgora(true) };
      if (pagamentosConfigurado()) {
        try { respostaExtra.pagamentos_resultado = await conferirPagamentos(); } catch { respostaExtra.pagamentos_resultado = { configurada: true, erro: "Não foi possível conferir a cobrança com a Codaria agora" }; }
      }
    } else if (acao === "pagamentos_criar_cobranca") {
      const metodo = texto(corpo.metodo, 20);
      if (!["cartao", "boleto", "ambos"].includes(metodo || "ambos")) return erro("Escolha cartão, boleto ou os dois para pagar a mensalidade");
      const referencia = texto(corpo.referencia, 80);
      if (referencia && !/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/.test(referencia)) return erro("Referência da cobrança inválida");
      respostaExtra = { cobranca: await criarCobrancaMensalidade((metodo || "ambos") as "cartao" | "boleto" | "ambos", referencia || undefined) };
    } else if (acao === "pagamentos_conferir") {
      respostaExtra = { pagamentos_resultado: await conferirPagamentos() };
    } else if (acao === "listar_copias_nuvem") {
      respostaExtra = { copias_nuvem: await listarCopiasDaNuvem() };
    } else if (acao === "restaurar_nuvem") {
      if (corpo.confirmou_restauracao !== true) return erro("Confirme que quer baixar a cópia da nuvem. Os dados atuais ficam guardados em backup e a cópia vale ao reiniciar o sistema.");
      const conferencia = conferirOuDefinirSenhaMestre(req, corpo, usuario.id, "Restaurar a cópia da nuvem");
      if (conferencia.erro) return erro(conferencia.erro, conferencia.status || 403);
      respostaExtra = { restauracao: await restaurarDaNuvem(usuario.id, texto(corpo.copia_chave, 300) || "") };
    } else if (acao === "restaurar_tabelas_nuvem") {
      if (corpo.confirmou_restauracao !== true) return erro("Confirme que quer restaurar das tabelas do banco dedicado. Os dados atuais ficam guardados em backup, a restauração vale ao reiniciar e a equipe volta com o mesmo PIN/senha.");
      const conferencia = conferirOuDefinirSenhaMestre(req, corpo, usuario.id, "Restaurar das tabelas");
      if (conferencia.erro) return erro(conferencia.erro, conferencia.status || 403);
      respostaExtra = { restauracao: await restaurarDasTabelas(usuario.id) };
    } else if (acao === "sincronia_comecar_do_zero") {
      if (corpo.confirmou_comecar_do_zero !== true) return erro("Confirme que este computador começa do zero e a cópia dele substitui a guardada na nuvem.");
      const conferencia = conferirOuDefinirSenhaMestre(req, corpo, usuario.id, "Começar do zero");
      if (conferencia.erro) return erro(conferencia.erro, conferencia.status || 403);
      respostaExtra = { sincronia_resultado: comecarDoZeroNaNuvem(usuario.id) };
    } else if (["abrir_mesa", "checkout_mesa", "confirmar_checkout", "liberar_mesa"].includes(acao)) {
      if (!["dono", "recepcionista", "garcom"].includes(usuario.papel)) return erro("Cozinha não mexe no estado das comandas", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      if (!numero) return erro("Número da comanda inválido");
      const mesa = db.prepare("SELECT m.*, a.ativa AS area_ativa FROM mesas m JOIN areas a ON a.id=m.area_id WHERE m.numero=?").get(numero) as any;
      if (!mesa) return erro(`${nomeComanda(numero)} não existe`);
      const agoraIso = new Date().toISOString();
      if (acao === "abrir_mesa") {
        if (mesa.tipo === "mesa" && mesa.area_ativa === 0) return erro(`${nomeComanda(numero, mesa.tipo)} é de área desligada nas configurações; ligue a área antes de abrir`);
        if (mesa.estado === "limpeza") return erro(`${nomeComanda(numero, mesa.tipo)} ${aguardandoNome(mesa.tipo).toLowerCase()}; libere antes de abrir nova comanda`);
        if (mesa.estado === "checkout") return erro(`${nomeComanda(numero, mesa.tipo)} em checkout, aguardando confirmação do caixa`);
        if (mesa.estado !== "livre") return erro(`${nomeComanda(numero, mesa.tipo)} já está aberta`);
        const clienteNome = texto(corpo.cliente_nome, 60);
        const clienteTelefone = somenteDigitos(texto(corpo.cliente_telefone, 30)).slice(0, 13);
        const clienteEndereco = texto(corpo.cliente_endereco, 160);
        if (mesa.tipo === "entrega" && (!clienteNome || !clienteTelefone || !clienteEndereco)) return erro("Entrega precisa de nome, telefone e endereço do cliente");
        const taxaEntrega = mesa.tipo === "entrega" ? Number((db.prepare("SELECT valor FROM configuracoes WHERE chave='taxa_entrega_centavos'").get() as { valor: string } | undefined)?.valor || 0) : 0;
        const turnoCouvert = turnoAberto();
        const couvertValor = mesa.tipo === "mesa" && turnoCouvert ? turnoCouvert.couvert_centavos || 0 : 0;
        const couvertPessoas = couvertValor > 0 ? Math.max(0, Math.min(99, inteiro(corpo.pessoas, 0, 99) ?? 1)) : 0;
        db.prepare("UPDATE mesas SET estado='aberta',aberta_por=?,aberta_em=?,cliente_nome=?,cliente_telefone=?,cliente_endereco=?,entrega_estado=?,taxa_entrega_centavos=?,couvert_pessoas=?,couvert_valor_centavos=?,checkout_por=NULL,checkout_em=NULL,checkout_total_centavos=NULL,checkout_confirmado_por=NULL,checkout_confirmado_em=NULL,liberada_por=NULL,liberada_em=NULL,checkout_formas_json='[]' WHERE numero=?").run(usuario.id, agoraIso, clienteNome, clienteTelefone, clienteEndereco, mesa.tipo === "entrega" ? "preparando" : "", taxaEntrega, couvertPessoas, couvertValor, numero);
        criarComanda(numero, usuario.id, agoraIso);
        registrar("mesa_aberta", usuario.id, `${mesa.tipo === "balcao" ? `Comanda de balcão ${numero}` : mesa.tipo === "entrega" ? `Entrega ${numero}` : `Mesa ${numero}`} aberta por ${usuario.nome}${clienteNome ? ` para ${clienteNome}` : ""}${mesa.tipo === "entrega" ? ` · ${clienteEndereco} · ${clienteTelefone}` : ""}`);
      } else if (acao === "checkout_mesa") {
        if (mesa.estado !== "aberta") return erro(`${nomeComanda(numero, mesa.tipo)} não está aberta para checkout`);
        const infoTotal = totalDaMesa(mesa);
        const total = { total: infoTotal.total };
        const baseTotal = { pedidos: infoTotal.pedidos };
        if (usuario.papel === "garcom" && !(total.total === 0 && baseTotal.pedidos === 0)) {
          const cfg = Object.fromEntries((db.prepare("SELECT chave,valor FROM configuracoes WHERE chave IN ('pagamento_modo','fechamento_garcom')").all() as { chave: string; valor: string }[]).map((r) => [r.chave, r.valor]));
          if (cfg.pagamento_modo !== "mesa") return erro(`Checkout ${referenciaComanda(numero, mesa.tipo)} é no caixa, conforme a configuração do dono`, 403);
        }
        const pendentes = db.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE mesa_numero=? AND estado<>'entregue' AND feito_em>=?").get(numero, mesa.aberta_em) as { n: number };
        if (pendentes.n > 0 && mesa.tipo === "mesa") return erro(`Mesa ${numero} tem ${pendentes.n} pedido(s) ainda não entregue(s); checkout bloqueado`);
        if (total.total === 0 && baseTotal.pedidos === 0) {
          marcarCheckoutComanda(mesa.comanda_id ?? null, agoraIso);
          db.prepare("UPDATE mesas SET estado='livre',liberada_por=?,liberada_em=?,cliente_nome='',cliente_telefone='',cliente_endereco='',entrega_estado='',taxa_entrega_centavos=0,couvert_pessoas=0,couvert_valor_centavos=0,aguardando_pagamento_pdv=0,chamado_garcom_em=NULL,checkout_formas_json='[]',checkout_total_centavos=NULL WHERE numero=?").run(usuario.id, agoraIso, numero);
          registrar("mesa_fechada_sem_itens", usuario.id, `${nomeComanda(numero, mesa.tipo)} fechada sem itens por ${usuario.nome}; voltou a ficar livre, sem pagamento`);
        } else if (usuario.papel === "garcom") {
          const conferencia = validarFormasPagamento(corpo.formas, total.total);
          if ("erro" in conferencia) return erro(conferencia.erro || "Confira o modo de pagamento");
          marcarCheckoutComanda(mesa.comanda_id ?? null, agoraIso);
          db.prepare("UPDATE mesas SET estado='checkout',checkout_por=?,checkout_em=?,checkout_total_centavos=?,checkout_formas_json=? WHERE numero=?").run(usuario.id, agoraIso, total.total, JSON.stringify(conferencia.formas), numero);
          registrar("mesa_checkout", usuario.id, `Pagamento recebido na mesa por ${usuario.nome} (${referenciaComanda(numero, mesa.tipo)}): ${descreverFormas(conferencia.formas)}; aguardando o caixa conferir e fechar`);
        } else {
          const conferencia = validarFormasPagamento(corpo.formas, total.total);
          if ("erro" in conferencia) return erro(`${conferencia.erro || "Confira o modo de pagamento"}. Sem as formas, ${nomeComanda(numero, mesa.tipo).toLowerCase()} com itens não fecha: informe as formas ou finalize pelo PDV. Nada foi fechado.`);
          const gravado = gravarPagamentoCheckout(mesa, usuario, agoraIso, conferencia.formas, infoTotal);
          respostaExtra = { pagamento: { id: gravado.pagamentoId, mesa_numero: numero, subtotal_centavos: infoTotal.subtotal, taxa_entrega_centavos: infoTotal.taxaEntrega, couvert_centavos: infoTotal.couvert, total_centavos: total.total, forma: gravado.forma, formas: conferencia.formas, recebido_centavos: gravado.recebido, troco_centavos: gravado.troco } };
          registrar("pagamento_registrado", usuario.id, `Checkout ${referenciaComanda(numero, mesa.tipo)} por ${usuario.nome}: total ${total.total} centavos em ${descreverFormas(conferencia.formas) || "sem pagamento"}; ${aguardandoNome(mesa.tipo).toLowerCase()}`);
        }
      } else if (acao === "confirmar_checkout") {
        if (usuario.papel === "garcom") return erro("Só o caixa confirma o checkout feito pelo garçom", 403);
        if (mesa.estado !== "checkout") return erro(`${nomeComanda(numero, mesa.tipo)} não está aguardando confirmação de checkout`);
        const infoTotal = totalDaMesa(mesa);
        const registradas = (() => { try { const lista = JSON.parse(mesa.checkout_formas_json || "[]"); return Array.isArray(lista) ? lista : []; } catch { return []; } })();
        const formasEnviadas = Array.isArray(corpo.formas) && corpo.formas.length ? corpo.formas : null;
        if (infoTotal.total > 0 && !formasEnviadas && !registradas.length) return erro(`${nomeComanda(numero, mesa.tipo)} está aguardando o caixa sem formas de pagamento registradas: informe as formas para confirmar ou finalize pelo PDV. Nada foi fechado e o pagamento não some.`);
        const conferencia = validarFormasPagamento(formasEnviadas || registradas, infoTotal.total, { recebidoPodeFaltar: !formasEnviadas && registradas.length > 0 });
        if ("erro" in conferencia) return erro(`${conferencia.erro || "Confira o modo de pagamento"}. Confira as formas no PDV antes de confirmar; nada foi fechado.`);
        if (infoTotal.total === 0 && infoTotal.pedidos === 0) {
          marcarCheckoutComanda(mesa.comanda_id ?? null, agoraIso);
          db.prepare("UPDATE mesas SET estado='limpeza',checkout_confirmado_por=?,checkout_confirmado_em=?,aguardando_pagamento_pdv=0,chamado_garcom_em=NULL,checkout_formas_json='[]' WHERE numero=?").run(usuario.id, agoraIso, numero);
          registrar("mesa_checkout_confirmado", usuario.id, `Checkout ${referenciaComanda(numero, mesa.tipo)} sem itens confirmado por ${usuario.nome}; ${aguardandoNome(mesa.tipo).toLowerCase()}, sem pagamento`);
        } else {
          const gravado = gravarPagamentoCheckout(mesa, usuario, agoraIso, conferencia.formas, infoTotal);
          respostaExtra = { pagamento: { id: gravado.pagamentoId, mesa_numero: numero, subtotal_centavos: infoTotal.subtotal, taxa_entrega_centavos: infoTotal.taxaEntrega, couvert_centavos: infoTotal.couvert, total_centavos: infoTotal.total, forma: gravado.forma, formas: conferencia.formas, recebido_centavos: gravado.recebido, troco_centavos: gravado.troco } };
          registrar("mesa_checkout_confirmado", usuario.id, `Checkout ${referenciaComanda(numero, mesa.tipo)} confirmado por ${usuario.nome}: total ${infoTotal.total} centavos em ${descreverFormas(conferencia.formas) || "sem pagamento"}${registradas.length && !formasEnviadas ? ", conferindo o recebimento do garçom" : ""}; ${aguardandoNome(mesa.tipo).toLowerCase()}`);
        }
      } else {
        if (mesa.estado === "aberta") return erro(`${nomeComanda(numero, mesa.tipo)} ainda está aberta; faça o checkout antes de liberar`);
        if (mesa.estado === "checkout") return erro(`${nomeComanda(numero, mesa.tipo)} em checkout; o caixa precisa confirmar antes de liberar`);
        if (mesa.estado !== "limpeza") return erro(`${nomeComanda(numero, mesa.tipo)} já está livre`);
        db.prepare("UPDATE mesas SET estado='livre',liberada_por=?,liberada_em=?,cliente_nome='',cliente_telefone='',cliente_endereco='',entrega_estado='',taxa_entrega_centavos=0,couvert_pessoas=0,couvert_valor_centavos=0,aguardando_pagamento_pdv=0,chamado_garcom_em=NULL,checkout_formas_json='[]' WHERE numero=?").run(usuario.id, agoraIso, numero);
        registrar("mesa_liberada", usuario.id, `${nomeComanda(numero, mesa.tipo)} ${mesa.tipo === "mesa" ? "limpa e liberada" : "liberada"} por ${usuario.nome}`);
      }
    } else if (acao === "ajustar_couvert") {
      if (!["dono", "recepcionista", "garcom"].includes(usuario.papel)) return erro("Cozinha não mexe no couvert", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      const pessoas = inteiro(corpo.pessoas, 0, 99);
      if (!numero || pessoas === null) return erro("Informe a quantidade de pessoas do couvert");
      const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as any;
      if (!mesa || mesa.tipo !== "mesa" || mesa.estado !== "aberta") return erro("Couvert só se ajusta em mesa aberta");
      db.prepare("UPDATE mesas SET couvert_pessoas=? WHERE numero=?").run(pessoas, numero);
      registrar("couvert_ajustado", usuario.id, `Couvert da mesa ${numero} ajustado para ${pessoas} pessoa(s) por ${usuario.nome}`);
    } else if (acao === "entrega_estado") {
      if (!["dono", "recepcionista", "garcom"].includes(usuario.papel)) return erro("Cozinha não mexe na entrega", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      const novoEstado = texto(corpo.entrega_estado, 20);
      if (!numero || !["preparando", "saiu", "entregue"].includes(novoEstado)) return erro("Estado de entrega inválido");
      const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as any;
      if (!mesa || mesa.tipo !== "entrega") return erro("Esta comanda não é de entrega");
      if (mesa.estado === "livre") return erro("Esta entrega já foi encerrada");
      db.prepare("UPDATE mesas SET entrega_estado=? WHERE numero=?").run(novoEstado, numero);
      registrar("entrega_estado", usuario.id, `Entrega ${numero} ${novoEstado === "saiu" ? "saiu para entrega" : novoEstado === "entregue" ? "foi entregue" : "voltou para preparando"} por ${usuario.nome}`);
    } else if (acao === "finalizar_checkout_pdv") {
      if (!["dono", "recepcionista"].includes(usuario.papel)) return erro("Só o caixa finaliza o checkout do PDV", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      if (!numero) return erro("Número da comanda inválido");
      const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as any;
      if (!mesa) return erro(`${nomeComanda(numero)} não existe`);
      if (!["aberta", "checkout"].includes(mesa.estado)) return erro(`${nomeComanda(numero, mesa.tipo)} não está aberta nem em checkout`);
      const pendentes = db.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE mesa_numero=? AND estado<>'entregue' AND feito_em>=?").get(numero, mesa.aberta_em) as { n: number };
      if (pendentes.n > 0 && mesa.tipo === "mesa") return erro(`Mesa ${numero} tem ${pendentes.n} pedido(s) ainda não entregue(s); checkout bloqueado`);
      if (pendentes.n > 0 && corpo.confirmou_pendente !== true) return erro(`Há ${pendentes.n} pedido(s) ainda não entregue(s) nesta comanda. Confirme que quer finalizar mesmo assim.`, 409);
      const desconto = inteiro(corpo.desconto_centavos ?? 0, 0, 10000000);
      const acrescimo = inteiro(corpo.acrescimo_centavos ?? 0, 0, 10000000);
      if (desconto === null || acrescimo === null) return erro("Desconto e acréscimo devem ser valores válidos");
      const formaLegada = texto(corpo.forma, 20);
      const linhas = Array.isArray(corpo.itens_adicionados) ? corpo.itens_adicionados.slice(0, 50) : [];
      const adicionados: any[] = [];
      let totalAdicionados = 0;
      for (const linha of linhas) {
        const quantidade = inteiro(linha.quantidade, 1, 99);
        if (!quantidade) return erro("Quantidade inválida em item adicionado no checkout");
        if (linha.item_id) {
          const itemId = inteiro(linha.item_id, 1, 999999);
          if (!itemId) return erro("Item inválido adicionado no checkout");
          const item = db.prepare("SELECT * FROM itens WHERE id=? AND ativo=1").get(itemId) as any;
          if (!item) return erro("Item adicionado não existe mais no cardápio");
          adicionados.push({ item_id: item.id, nome: item.nome, preco_centavos: item.preco_centavos, quantidade });
          totalAdicionados += item.preco_centavos * quantidade;
        } else {
          const nome = texto(linha.nome, 80);
          const preco = inteiro(linha.preco_centavos, 1, 10000000);
          if (!nome || preco === null) return erro("Item avulso precisa de nome e preço válido");
          adicionados.push({ item_id: null, nome, preco_centavos: preco, quantidade });
          totalAdicionados += preco * quantidade;
        }
      }
      const cfgEstoque = Object.fromEntries((db.prepare("SELECT chave,valor FROM configuracoes WHERE chave IN ('controla_estoque','bloqueio_estoque')").all() as any[]).map((r) => [r.chave, r.valor]));
      const bloqueioEstoque = cfgEstoque.controla_estoque === "sim" && cfgEstoque.bloqueio_estoque === "sim";
      if (bloqueioEstoque) for (const linha of adicionados) if (linha.item_id) { const itemEstoque = db.prepare("SELECT nome,estoque_quantidade FROM itens WHERE id=?").get(linha.item_id) as any; if (itemEstoque?.estoque_quantidade !== null && itemEstoque?.estoque_quantidade !== undefined && itemEstoque.estoque_quantidade < linha.quantidade) return erro(`${itemEstoque.nome} está sem estoque suficiente`); }
      const base = db.prepare("SELECT COALESCE(SUM(total_centavos),0) AS total FROM pedidos WHERE mesa_numero=? AND feito_em>=?").get(numero, mesa.aberta_em) as { total: number };
      const subtotal = base.total + totalAdicionados;
      const taxaEntrega = mesa.taxa_entrega_centavos || 0;
      const couvert = (mesa.couvert_pessoas || 0) * (mesa.couvert_valor_centavos || 0);
      const total = subtotal - desconto + acrescimo + taxaEntrega + couvert;
      if (total < 0) return erro("Desconto maior que o subtotal mais acréscimo");
      const conferenciaGarcom = mesa.estado === "checkout" && mesa.checkout_formas_json && mesa.checkout_formas_json !== "[]";
      const formasBrutas = Array.isArray(corpo.formas) && corpo.formas.length ? corpo.formas : conferenciaGarcom ? JSON.parse(mesa.checkout_formas_json) : total === 0 ? [] : [{ forma: formaLegada, valor_centavos: total, recebido_centavos: corpo.recebido_centavos }];
      const validacao = validarFormasPagamento(formasBrutas, total, { recebidoPodeFaltar: Boolean(conferenciaGarcom) });
      if ("erro" in validacao) return erro(validacao.erro || "Confira o modo de pagamento");
      const formas = validacao.formas;
      const parteDinheiro = formas.find((f) => f.forma === "dinheiro");
      const recebido: number | null = parteDinheiro ? parteDinheiro.recebido_centavos : null;
      const troco: number | null = parteDinheiro ? (parteDinheiro.recebido_centavos || 0) - parteDinheiro.valor_centavos : null;
      const forma = formas.length === 0 ? "sem_pagamento" : formas.length === 1 ? formas[0].forma : "misto";
      const agoraIso = new Date().toISOString();
      let pagamentoId = 0;
      db.exec("BEGIN IMMEDIATE");
      try {
        if (adicionados.length > 0) {
          const r = db.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em,preparo_em,preparo_por,finalizado_em,finalizado_por,entregue_em,entregue_por) VALUES(?,?,'entregue',?,?,?,?,?,?,?,?)").run(numero, mesa.aberta_por ?? usuario.id, totalAdicionados, agoraIso, agoraIso, usuario.id, agoraIso, usuario.id, agoraIso, usuario.id);
          const pedidoId = Number(r.lastInsertRowid);
          for (const linha of adicionados) db.prepare("INSERT INTO pedido_itens(pedido_id,item_id,nome,preco_centavos,quantidade,opcionais,retiradas,observacao) VALUES(?,?,?,?,?,'','','Adicionado no checkout do PDV')").run(pedidoId, linha.item_id, linha.nome, linha.preco_centavos, linha.quantidade);
        }
        if (cfgEstoque.controla_estoque === "sim") for (const linha of adicionados) if (linha.item_id) db.prepare("UPDATE itens SET estoque_quantidade=MAX(0,estoque_quantidade-?) WHERE id=? AND estoque_quantidade IS NOT NULL").run(linha.quantidade, linha.item_id);
        const turno = turnoAberto();
        const rp = db.prepare("INSERT INTO pagamentos(mesa_numero,comanda_id,subtotal_centavos,desconto_centavos,acrescimo_centavos,total_centavos,forma,recebido_centavos,troco_centavos,itens_adicionados,usuario_id,criado_em,turno_id,taxa_entrega_centavos,couvert_centavos) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(numero, mesa.comanda_id ?? null, subtotal, desconto, acrescimo, total, forma, recebido, troco, JSON.stringify(adicionados), usuario.id, agoraIso, turno?.id ?? null, taxaEntrega, couvert);
        pagamentoId = Number(rp.lastInsertRowid);
        for (const parte of formas) db.prepare("INSERT INTO pagamentos_formas(pagamento_id,forma,valor_centavos,recebido_centavos) VALUES(?,?,?,?)").run(pagamentoId, parte.forma, parte.valor_centavos, parte.recebido_centavos);
        marcarCheckoutComanda(mesa.comanda_id ?? null, agoraIso);
        if (total === 0 && subtotal === 0 && adicionados.length === 0) db.prepare("UPDATE mesas SET estado='livre',liberada_por=?,liberada_em=?,cliente_nome='',cliente_telefone='',cliente_endereco='',entrega_estado='',taxa_entrega_centavos=0,couvert_pessoas=0,couvert_valor_centavos=0,aguardando_pagamento_pdv=0,chamado_garcom_em=NULL,checkout_formas_json='[]',checkout_total_centavos=NULL WHERE numero=?").run(usuario.id, agoraIso, numero);
        else if (mesa.estado === "checkout") db.prepare("UPDATE mesas SET estado='limpeza',checkout_total_centavos=?,checkout_confirmado_por=?,checkout_confirmado_em=?,aguardando_pagamento_pdv=0,chamado_garcom_em=NULL,checkout_formas_json='[]' WHERE numero=?").run(total, usuario.id, agoraIso, numero);
        else db.prepare("UPDATE mesas SET estado='limpeza',checkout_por=?,checkout_em=?,checkout_total_centavos=?,checkout_confirmado_por=?,checkout_confirmado_em=?,aguardando_pagamento_pdv=0,chamado_garcom_em=NULL,checkout_formas_json='[]' WHERE numero=?").run(usuario.id, agoraIso, total, usuario.id, agoraIso, numero);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      respostaExtra = { pagamento: { id: pagamentoId, mesa_numero: numero, subtotal_centavos: subtotal, desconto_centavos: desconto, acrescimo_centavos: acrescimo, taxa_entrega_centavos: taxaEntrega, couvert_centavos: couvert, total_centavos: total, forma, formas, recebido_centavos: recebido, troco_centavos: troco, itens: adicionados } };
      registrar(total === 0 && subtotal === 0 ? "mesa_fechada_sem_itens" : "pagamento_registrado", usuario.id, total === 0 && subtotal === 0 ? `${nomeComanda(numero, mesa.tipo)} fechada sem itens no caixa por ${usuario.nome}; voltou a ficar livre, sem pagamento` : `Checkout ${mesa.tipo === "entrega" ? `da entrega ${numero}` : mesa.tipo === "balcao" ? `do balcão ${numero}` : `da mesa ${numero}`} finalizado no PDV por ${usuario.nome}: total ${total} centavos em ${forma}${conferenciaGarcom ? `, conferindo o recebimento do garçom (${descreverFormas(formas)})${troco !== null && troco < 0 ? `; diferença de ${-troco} centavos a menos no dinheiro entregue pelo garçom` : troco ? `; troco de ${troco} centavos` : ""}` : ""}${adicionados.length ? `, com ${adicionados.length} item(ns) adicionado(s) no checkout` : ""}${pendentes.n > 0 ? `, com ${pendentes.n} pedido(s) ainda não entregue(s) e confirmação de quem finalizou` : ""}; ${aguardandoNome(mesa.tipo).toLowerCase()}`);
    } else if (["abrir_turno", "movimentar_caixa", "fechar_turno"].includes(acao)) {
      if (!["dono", "recepcionista"].includes(usuario.papel)) return erro("Só o caixa mexe no turno", 403);
      const agoraIso = new Date().toISOString();
      if (acao === "abrir_turno") {
        if (turnoAberto()) return erro("Já existe um turno de caixa aberto");
        const fundo = inteiro(corpo.fundo_centavos ?? 0, 0, 100000000);
        const couvert = inteiro(corpo.couvert_centavos ?? 0, 0, 1000000);
        if (fundo === null || couvert === null) return erro("Confira o fundo de caixa e o couvert");
        const r = db.prepare("INSERT INTO turnos_caixa(aberto_por,aberto_em,fundo_centavos,couvert_centavos) VALUES(?,?,?,?)").run(usuario.id, agoraIso, fundo, couvert);
        respostaExtra = { turno: { id: Number(r.lastInsertRowid), fundo_centavos: fundo, couvert_centavos: couvert } };
        registrar("turno_aberto", usuario.id, `Turno de caixa aberto por ${usuario.nome} com fundo de ${fundo} centavos${couvert > 0 ? ` e couvert artístico de ${couvert} centavos por pessoa` : ""}`);
      } else if (acao === "movimentar_caixa") {
        const turno = turnoAberto();
        if (!turno) return erro("Abra o turno de caixa antes de registrar sangria ou suprimento");
        const tipo = texto(corpo.tipo, 20);
        const valor = inteiro(corpo.valor_centavos, 1, 100000000);
        const motivo = texto(corpo.motivo, 120);
        if (!["sangria", "suprimento"].includes(tipo)) return erro("Escolha sangria ou suprimento");
        if (valor === null) return erro("Informe o valor");
        if (!motivo) return erro("Informe o motivo");
        if (tipo === "sangria" && valor > resumoTurno(turno).dinheiro_esperado_centavos) return erro("Sangria maior que o dinheiro esperado no caixa");
        db.prepare("INSERT INTO movimentacoes_caixa(turno_id,tipo,valor_centavos,motivo,usuario_id,criado_em) VALUES(?,?,?,?,?,?)").run(turno.id, tipo, valor, motivo, usuario.id, agoraIso);
        registrar(tipo === "sangria" ? "sangria_caixa" : "suprimento_caixa", usuario.id, `${tipo === "sangria" ? "Sangria" : "Suprimento"} de ${valor} centavos por ${usuario.nome}: ${motivo}`);
      } else {
        const turno = turnoAberto();
        if (!turno) return erro("Não existe turno de caixa aberto para fechar");
        const informado = inteiro(corpo.dinheiro_informado_centavos, 0, 100000000);
        if (informado === null) return erro("Conte o dinheiro da gaveta e informe o valor");
        const esperado = resumoTurno(turno).dinheiro_esperado_centavos;
        const diferenca = informado - esperado;
        db.prepare("UPDATE turnos_caixa SET fechado_por=?,fechado_em=?,dinheiro_informado_centavos=?,dinheiro_esperado_centavos=?,diferenca_centavos=? WHERE id=?").run(usuario.id, agoraIso, informado, esperado, diferenca, turno.id);
        respostaExtra = { fechamento: { turno_id: turno.id, dinheiro_esperado_centavos: esperado, dinheiro_informado_centavos: informado, diferenca_centavos: diferenca } };
        registrar("turno_fechado", usuario.id, `Turno de caixa fechado por ${usuario.nome}: esperado ${esperado}, contado ${informado}, diferença ${diferenca} centavos`);
      }
    } else if (acao === "marcar_repasse_pago") {
      const garcomId = inteiro(corpo.garcom_id, 1, 999999);
      const periodo = texto(corpo.periodo, 10);
      const inicio = texto(corpo.inicio, 10);
      const fim = texto(corpo.fim, 10);
      const valor = inteiro(corpo.valor_centavos, 0, 100000000);
      if (!garcomId || !["hoje", "7", "30"].includes(periodo) || !/^\d{4}-\d{2}-\d{2}$/.test(inicio) || !/^\d{4}-\d{2}-\d{2}$/.test(fim) || valor === null) return erro("Confira o garçom, o período e o valor do repasse");
      const garcom = db.prepare("SELECT id,nome FROM usuarios WHERE id=? AND papel='garcom' AND ativo=1").get(garcomId) as any;
      if (!garcom) return erro("Garçom não encontrado");
      const jaPago = db.prepare("SELECT id FROM repasses_pagos WHERE garcom_id=? AND periodo=? AND inicio=?").get(garcomId, periodo, inicio);
      if (jaPago) return erro(`O repasse de ${garcom.nome} deste período já foi marcado como pago`);
      db.prepare("INSERT INTO repasses_pagos(garcom_id,periodo,inicio,fim,valor_centavos,pago_por,pago_em) VALUES(?,?,?,?,?,?,?)").run(garcomId, periodo, inicio, fim, valor, usuario.id, new Date().toISOString());
      registrar("repasse_pago", usuario.id, `Repasse de ${valor} centavos marcado como pago para ${garcom.nome} no período ${periodo} a partir de ${inicio}`);
    } else if (acao === "salvar_despesa") {
      const id = inteiro(corpo.id ?? 0, 0, 999999);
      const descricao = texto(corpo.descricao, 120);
      const valor = inteiro(corpo.valor_centavos, 1, 100000000);
      const vencimento = texto(corpo.vencimento, 10);
      if (id === null || !descricao || valor === null || !/^\d{4}-\d{2}-\d{2}$/.test(vencimento)) return erro("Confira a descrição, o valor e o vencimento da despesa");
      if (id > 0) db.prepare("UPDATE despesas SET descricao=?,valor_centavos=?,vencimento=? WHERE id=?").run(descricao, valor, vencimento, id);
      else db.prepare("INSERT INTO despesas(descricao,valor_centavos,vencimento,criado_por,criado_em) VALUES(?,?,?,?,?)").run(descricao, valor, vencimento, usuario.id, new Date().toISOString());
      registrar("despesa_salva", usuario.id, `Despesa ${descricao} de ${valor} centavos com vencimento em ${vencimento}`);
    } else if (acao === "pagar_despesa" || acao === "excluir_despesa") {
      const id = inteiro(corpo.id, 1, 999999);
      if (!id) return erro("Despesa inválida");
      const despesa = db.prepare("SELECT * FROM despesas WHERE id=?").get(id) as any;
      if (!despesa) return erro("Despesa não encontrada");
      if (acao === "pagar_despesa") {
        if (despesa.paga) return erro("Esta despesa já está marcada como paga");
        db.prepare("UPDATE despesas SET paga=1,paga_em=? WHERE id=?").run(new Date().toISOString(), id);
        registrar("despesa_paga", usuario.id, `Despesa ${despesa.descricao} marcada como paga`);
      } else {
        db.prepare("DELETE FROM despesas WHERE id=?").run(id);
        registrar("despesa_excluida", usuario.id, `Despesa ${despesa.descricao} excluída`);
      }
    } else if (acao === "mostrar_comanda" || acao === "regenerar_comanda") {
      if (!["dono", "recepcionista", "garcom"].includes(usuario.papel)) return erro("Cozinha não mostra comanda do cliente", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      if (!numero) return erro("Número da comanda inválido");
      const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as any;
      if (!mesa) return erro(`${nomeComanda(numero)} não existe`);
      if (mesa.estado === "livre") return erro(`${nomeComanda(numero, mesa.tipo)} não tem comanda aberta`);
      if (!mesa.comanda_id) criarComanda(numero, mesa.aberta_por ?? (usuario.id || null), mesa.aberta_em || new Date().toISOString());
      const mesaAtualizada = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as any;
      let comanda = db.prepare("SELECT * FROM comandas WHERE id=?").get(mesaAtualizada.comanda_id) as Comanda;
      if (!comanda.expira_em && !comanda.checkout_em) {
        const segundos = Number(process.env.CODARIAFOOD_COMANDA_VALIDADE_SEGUNDOS || 86400);
        const expira = new Date(Date.now() + (Number.isFinite(segundos) && segundos > 0 ? segundos : 86400) * 1000).toISOString();
        db.prepare("UPDATE comandas SET expira_em=? WHERE id=?").run(expira, comanda.id);
        comanda = { ...comanda, expira_em: expira };
      }
      const token = acao === "regenerar_comanda" ? regenerarComanda(comanda.id) : tokenDaComanda(comanda);
      if (acao === "regenerar_comanda") {
        registrar("comanda_qr_regenerado", usuario.id, `QR da comanda ${referenciaComanda(numero, mesa.tipo)} regenerado por ${usuario.nome}; link anterior invalidado`);
        comanda = db.prepare("SELECT * FROM comandas WHERE id=?").get(comanda.id) as Comanda;
      }
      const caminho = `/comanda/${token}`;
      const origemBruta = texto(corpo.origem, 200);
      const host = req.headers.get("host") || "";
      let url = caminho;
      try {
        const origem = new URL(origemBruta);
        if ((origem.protocol === "http:" || origem.protocol === "https:") && host && origem.host === host) url = `${origem.origin}${caminho}`;
      } catch {}
      const qr = await QRCode.toDataURL(url, { width: 560, margin: 2 });
      respostaExtra = { comanda: { numero, token, caminho, url, qr, expira_em: comanda.expira_em } };
    } else if (acao === "criar_pedido") {
      if (!["dono", "recepcionista", "garcom"].includes(usuario.papel)) return erro("Cozinha não lança pedido", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      if (!numero) return erro("Número da comanda inválido");
      const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as { estado: string; aberta_por: number | null; tipo: string } | undefined;
      if (!mesa) return erro(`${nomeComanda(numero)} não existe`);
      const clienteUuid = texto(corpo.cliente_uuid, 64) || null;
      const daFilaOffline = corpo.da_fila_offline === true;
      const feitoEmBruto = corpo.feito_em && Number.isFinite(new Date(String(corpo.feito_em)).getTime()) ? new Date(String(corpo.feito_em)).toISOString() : new Date().toISOString();
      if (mesa.estado !== "aberta") {
        const motivo = mesa.estado === "limpeza"
          ? `${nomeComanda(numero, mesa.tipo)} fechou e está ${aguardandoNome(mesa.tipo).toLowerCase()} quando o pedido offline chegou`
          : mesa.estado === "checkout"
            ? `${nomeComanda(numero, mesa.tipo)} já estava em checkout quando o pedido offline chegou`
            : `${nomeComanda(numero, mesa.tipo)} já estava fechada/livre quando o pedido offline chegou`;
        if (daFilaOffline) {
          if (clienteUuid) {
            const jaPedido = db.prepare("SELECT id FROM pedidos WHERE cliente_uuid=?").get(clienteUuid) as { id: number } | undefined;
            if (jaPedido) return NextResponse.json({ ...estado(usuarioPainel), pedido_id: jaPedido.id, duplicado: true });
          }
          return guardarConflito(numero, clienteUuid, feitoEmBruto, motivo);
        }
        if (mesa.estado === "limpeza") return erro(`${nomeComanda(numero, mesa.tipo)} ${aguardandoNome(mesa.tipo).toLowerCase()}; não recebe pedido`);
        if (mesa.estado === "checkout") return erro(`${nomeComanda(numero, mesa.tipo)} em checkout; não recebe pedido`);
        return erro(`${nomeComanda(numero, mesa.tipo)} está livre; abra ${estaComanda(mesa.tipo)} antes de lançar pedido`);
      }
      if (clienteUuid) {
        const jaExiste = db.prepare("SELECT id FROM pedidos WHERE cliente_uuid=?").get(clienteUuid) as { id: number } | undefined;
        if (jaExiste) {
          respostaExtra = { pedido_id: jaExiste.id, duplicado: true };
          avisar(acao, usuario.nome);
          return NextResponse.json({ ...estado(usuarioPainel), ...(usuarioPainel.papel === "dono" ? { assinatura: assinaturaAtual() } : {}), ...respostaExtra });
        }
      }
      let feitoEm = new Date().toISOString();
      if (corpo.feito_em) {
        const instante = new Date(String(corpo.feito_em)).getTime();
        if (!Number.isFinite(instante) || instante > Date.now() + 5 * 60000 || instante < Date.now() - 48 * 60 * 60000) return erro("Horário original do pedido inválido");
        feitoEm = new Date(instante).toISOString();
        const mesaCompleta = db.prepare("SELECT aberta_em FROM mesas WHERE numero=?").get(numero) as { aberta_em: string | null };
        if (mesaCompleta.aberta_em && feitoEm < mesaCompleta.aberta_em) feitoEm = mesaCompleta.aberta_em;
      }
      const linhas = Array.isArray(corpo.itens) ? corpo.itens.slice(0, 50) : [];
      if (!linhas.length) return erro("Adicione pelo menos um item ao pedido");
      const preparados: any[] = [];
      let total = 0;
      for (const linha of linhas) {
        const itemId = inteiro(linha.item_id, 1, 999999);
        const quantidade = inteiro(linha.quantidade, 1, 99);
        if (!itemId || !quantidade) {
          if (daFilaOffline) return guardarConflito(numero, clienteUuid, feitoEmBruto, "Item ou quantidade inválida no pedido lançado offline");
          return erro("Item ou quantidade inválida no pedido");
        }
        const item = db.prepare("SELECT * FROM itens WHERE id=? AND ativo=1").get(itemId) as any;
        if (!item) {
          if (daFilaOffline) return guardarConflito(numero, clienteUuid, feitoEmBruto, `"${texto(linha.nome, 80) || "Item"}" não existe mais no cardápio quando o pedido offline chegou`);
          return erro("Item não existe mais no cardápio");
        }
        const permitidos = (lista: string) => lista.split(",").map((x) => x.trim()).filter(Boolean);
        const escolhidos = (valores: unknown, lista: string) => {
          const opcoes = permitidos(lista);
          const pedidosLista = Array.isArray(valores) ? valores.map((v) => texto(v, 60)) : [];
          return pedidosLista.filter((v) => opcoes.includes(v));
        };
        const opcionais = escolhidos(linha.opcionais, item.opcionais).join(", ");
        const retiradas = escolhidos(linha.retiradas, item.retiradas).join(", ");
        preparados.push({ item, quantidade, opcionais, retiradas, observacao: texto(linha.observacao, 160) });
        total += item.preco_centavos * quantidade;
      }
      const cfgEstoquePedido = Object.fromEntries((db.prepare("SELECT chave,valor FROM configuracoes WHERE chave IN ('controla_estoque','bloqueio_estoque')").all() as any[]).map((r) => [r.chave, r.valor]));
      const bloqueio = cfgEstoquePedido.controla_estoque === "sim" && cfgEstoquePedido.bloqueio_estoque === "sim";
      if (bloqueio) {
        const porItem = new Map<number, number>();
        for (const linha of preparados) porItem.set(linha.item.id, (porItem.get(linha.item.id) || 0) + linha.quantidade);
        for (const [itemId, quantidade] of porItem) { const itemAtual = db.prepare("SELECT nome,estoque_quantidade FROM itens WHERE id=?").get(itemId) as any; if (itemAtual?.estoque_quantidade !== null && itemAtual?.estoque_quantidade !== undefined && itemAtual.estoque_quantidade < quantidade) { if (daFilaOffline) return guardarConflito(numero, clienteUuid, feitoEmBruto, `${itemAtual.nome} está sem estoque suficiente quando o pedido offline chegou`); return erro(`${itemAtual.nome} está sem estoque suficiente`); } }
      }
      db.exec("BEGIN IMMEDIATE");
      let pedidoId = 0;
      try {
        const temCozinha = preparados.some((linha) => linha.item.vai_cozinha !== 0);
        const r = temCozinha ? db.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em,cliente_uuid) VALUES(?,?,'feito',?,?,?)").run(numero, usuario.id, total, feitoEm, clienteUuid) : db.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em,finalizado_em,finalizado_por,cliente_uuid) VALUES(?,?,'finalizado',?,?,?,?,?)").run(numero, usuario.id, total, feitoEm, feitoEm, usuario.id, clienteUuid);
        pedidoId = Number(r.lastInsertRowid);
        for (const linha of preparados) { db.prepare("INSERT INTO pedido_itens(pedido_id,item_id,nome,preco_centavos,quantidade,opcionais,retiradas,observacao,vai_cozinha) VALUES(?,?,?,?,?,?,?,?,?)").run(pedidoId, linha.item.id, linha.item.nome, linha.item.preco_centavos, linha.quantidade, linha.opcionais, linha.retiradas, linha.observacao, linha.item.vai_cozinha === 0 ? 0 : 1); if (cfgEstoquePedido.controla_estoque === "sim") db.prepare("UPDATE itens SET estoque_quantidade=MAX(0,estoque_quantidade-?) WHERE id=? AND estoque_quantidade IS NOT NULL").run(linha.quantidade, linha.item.id); }
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      respostaExtra = { pedido_id: pedidoId, duplicado: false, sem_cozinha: !preparados.some((linha) => linha.item.vai_cozinha !== 0) };
      registrar("pedido_feito", usuario.id, `Pedido ${pedidoId} ${referenciaComanda(numero, mesa.tipo)} lançado por ${usuario.nome}${corpo.feito_em ? " (sincronizado da fila offline, horário original preservado)" : ""}`);
    } else if (acao === "aprovar_conflito" || acao === "descartar_conflito") {
      if (!["dono", "recepcionista"].includes(usuario.papel)) return erro("Só o caixa decide pedido em conflito", 403);
      const conflitoId = inteiro(corpo.conflito_id, 1, 999999999);
      if (!conflitoId) return erro("Conflito inválido");
      const conflito = db.prepare("SELECT * FROM pedidos_conflito WHERE id=?").get(conflitoId) as any;
      if (!conflito || conflito.estado !== "pendente") return erro("Este pedido em conflito já foi decidido");
      const agoraIso = new Date().toISOString();
      if (acao === "descartar_conflito") {
        db.prepare("UPDATE pedidos_conflito SET estado='descartado',decidido_por=?,decidido_em=? WHERE id=?").run(usuario.id, agoraIso, conflitoId);
        registrar("pedido_conflito_descartado", usuario.id, `Pedido em conflito ${referenciaComanda(conflito.mesa_numero)} descartado por ${usuario.nome} (motivo original: ${conflito.motivo})`);
        respostaExtra = { conflito_descartado: conflitoId };
      } else {
        const jaPedido = db.prepare("SELECT id FROM pedidos WHERE cliente_uuid=?").get(conflito.cliente_uuid) as { id: number } | undefined;
        if (jaPedido) {
          db.prepare("UPDATE pedidos_conflito SET estado='aprovado',decidido_por=?,decidido_em=?,pedido_id=? WHERE id=?").run(usuario.id, agoraIso, jaPedido.id, conflitoId);
          respostaExtra = { conflito_aprovado: conflitoId, pedido_id: jaPedido.id, duplicado: true };
        } else {
          const linhasConflito = (() => { try { return JSON.parse(conflito.itens); } catch { return []; } })() as any[];
          const preparadosConflito: any[] = [];
          let totalConflito = 0;
          for (const linha of linhasConflito) {
            const item = linha.item_id ? db.prepare("SELECT * FROM itens WHERE id=? AND ativo=1").get(linha.item_id) as any : null;
            if (!item) return erro(`"${linha.nome || "Item"}" não existe mais no cardápio: recadastre o item ou descarte o conflito. Nada foi lançado.`);
            const permitidos = (lista: string) => lista.split(",").map((x) => x.trim()).filter(Boolean);
            preparadosConflito.push({
              item,
              quantidade: Math.max(1, Math.min(99, Number(linha.quantidade) || 1)),
              opcionais: (Array.isArray(linha.opcionais) ? linha.opcionais : []).filter((v: string) => permitidos(item.opcionais).includes(v)).join(", "),
              retiradas: (Array.isArray(linha.retiradas) ? linha.retiradas : []).filter((v: string) => permitidos(item.retiradas).includes(v)).join(", "),
              observacao: texto(linha.observacao, 160),
            });
            totalConflito += item.preco_centavos * preparadosConflito[preparadosConflito.length - 1].quantidade;
          }
          if (!preparadosConflito.length) return erro("Pedido em conflito sem itens: descarte pelo caixa. Nada foi lançado.");
          const mesaConflito = db.prepare("SELECT * FROM mesas WHERE numero=?").get(conflito.mesa_numero) as any;
          if (!mesaConflito) return erro(`${nomeComanda(conflito.mesa_numero)} não existe mais`);
          db.exec("BEGIN IMMEDIATE");
          try {
            if (mesaConflito.estado !== "aberta") {
              db.prepare("UPDATE mesas SET estado='aberta',aberta_por=?,aberta_em=?,checkout_por=NULL,checkout_em=NULL,checkout_total_centavos=NULL,checkout_confirmado_por=NULL,checkout_confirmado_em=NULL,liberada_por=NULL,liberada_em=NULL WHERE numero=?")
                .run(conflito.garcom_id || usuario.id, conflito.feito_em, conflito.mesa_numero);
              criarComanda(conflito.mesa_numero, conflito.garcom_id || usuario.id, conflito.feito_em);
            }
            const temCozinhaConflito = preparadosConflito.some((linha) => linha.item.vai_cozinha !== 0);
            const r = temCozinhaConflito
              ? db.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em,cliente_uuid) VALUES(?,?,'feito',?,?,?)").run(conflito.mesa_numero, conflito.garcom_id || usuario.id, totalConflito, conflito.feito_em, conflito.cliente_uuid)
              : db.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em,finalizado_em,finalizado_por,cliente_uuid) VALUES(?,?,'finalizado',?,?,?,?,?)").run(conflito.mesa_numero, conflito.garcom_id || usuario.id, totalConflito, conflito.feito_em, conflito.feito_em, conflito.garcom_id || usuario.id, conflito.cliente_uuid);
            const pedidoIdConflito = Number(r.lastInsertRowid);
            for (const linha of preparadosConflito) db.prepare("INSERT INTO pedido_itens(pedido_id,item_id,nome,preco_centavos,quantidade,opcionais,retiradas,observacao,vai_cozinha) VALUES(?,?,?,?,?,?,?,?,?)").run(pedidoIdConflito, linha.item.id, linha.item.nome, linha.item.preco_centavos, linha.quantidade, linha.opcionais, linha.retiradas, linha.observacao, linha.item.vai_cozinha === 0 ? 0 : 1);
            db.prepare("UPDATE pedidos_conflito SET estado='aprovado',decidido_por=?,decidido_em=?,pedido_id=? WHERE id=?").run(usuario.id, agoraIso, pedidoIdConflito, conflitoId);
            db.exec("COMMIT");
            registrar("pedido_conflito_aprovado", usuario.id, `Pedido em conflito ${referenciaComanda(conflito.mesa_numero)} aprovado por ${usuario.nome} e lançado como pedido ${pedidoIdConflito} com horário original`);
            respostaExtra = { conflito_aprovado: conflitoId, pedido_id: pedidoIdConflito };
          } catch (e) { db.exec("ROLLBACK"); throw e; }
        }
      }
    } else if (acao === "vincular_tablet" || acao === "desvincular_tablet" || acao === "reabrir_mesa" || acao === "atender_chamado") {
      if (!["dono", "recepcionista"].includes(usuario.papel)) return erro("Só o dono ou o caixa mexem no tablet da mesa e na reabertura", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      if (!numero) return erro("Número da mesa inválido");
      const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as any;
      if (!mesa) return erro(`${nomeComanda(numero)} não existe`);
      if (acao === "vincular_tablet") {
        if (mesa.tipo !== "mesa") return erro("Tablet self-service é só para mesa do salão");
        const { randomBytes, createHash } = await import("node:crypto");
        const token = randomBytes(24).toString("hex");
        db.prepare("INSERT INTO tablets_mesa(mesa_numero,token_hash,vinculado_por,vinculado_em) VALUES(?,?,?,?) ON CONFLICT(mesa_numero) DO UPDATE SET token_hash=excluded.token_hash,vinculado_por=excluded.vinculado_por,vinculado_em=excluded.vinculado_em")
          .run(numero, createHash("sha256").update(token).digest("hex"), usuario.id, new Date().toISOString());
        registrar("tablet_vinculado", usuario.id, `Tablet self-service vinculado à mesa ${numero} por ${usuario.nome} (vínculo anterior, se havia, foi substituído)`);
        respostaExtra = { tablet_token: token, tablet_mesa: numero };
      } else if (acao === "desvincular_tablet") {
        db.prepare("DELETE FROM tablets_mesa WHERE mesa_numero=?").run(numero);
        registrar("tablet_desvinculado", usuario.id, `Tablet self-service desvinculado da mesa ${numero} por ${usuario.nome}`);
        respostaExtra = { tablet_desvinculado: numero };
      } else if (acao === "atender_chamado") {
        db.prepare("UPDATE mesas SET chamado_garcom_em=NULL WHERE numero=?").run(numero);
        registrar("chamado_atendido", usuario.id, `Chamado do cliente ${referenciaComanda(numero, mesa.tipo)} atendido por ${usuario.nome}`);
      } else {
        if (mesa.estado !== "checkout") return erro(`${nomeComanda(numero, mesa.tipo)} não está fechada aguardando pagamento`);
        db.prepare("UPDATE mesas SET estado='aberta',checkout_por=NULL,checkout_em=NULL,checkout_total_centavos=NULL,aguardando_pagamento_pdv=0 WHERE numero=?").run(numero);
        registrar("mesa_reaberta", usuario.id, `${nomeComanda(numero, mesa.tipo)} reaberta por ${usuario.nome}; pagamento no PDV cancelado`);
      }
    } else if (acao === "iniciar_preparo" || acao === "finalizar_pedido") {
      if (!["dono", "cozinha"].includes(usuario.papel)) return erro("Só a cozinha mexe no preparo", 403);
      const pedidoId = inteiro(corpo.pedido_id, 1, 999999999);
      if (!pedidoId) return erro("Número do pedido inválido");
      const pedido = db.prepare("SELECT * FROM pedidos WHERE id=?").get(pedidoId) as any;
      if (!pedido) return erro(`Pedido ${pedidoId} não existe`);
      if (acao === "iniciar_preparo") {
        if (pedido.estado !== "feito") return erro(`Pedido ${pedidoId} não está aguardando preparo`);
        db.prepare("UPDATE pedidos SET estado='preparo',preparo_em=?,preparo_por=? WHERE id=?").run(new Date().toISOString(), usuario.id, pedidoId);
        registrar("preparo_iniciado", usuario.id, `Pedido ${pedidoId} em preparo por ${usuario.nome}`);
      } else {
        if (pedido.estado !== "preparo") return erro(`Pedido ${pedidoId} precisa estar em preparo para finalizar`);
        db.prepare("UPDATE pedidos SET estado='finalizado',finalizado_em=?,finalizado_por=? WHERE id=?").run(new Date().toISOString(), usuario.id, pedidoId);
        registrar("pedido_pronto", usuario.id, `Pedido ${pedidoId} pronto, finalizado por ${usuario.nome}`);
      }
    } else if (acao === "entregar_pedido") {
      if (!["dono", "recepcionista", "garcom"].includes(usuario.papel)) return erro("Cozinha não registra entrega", 403);
      const pedidoId = inteiro(corpo.pedido_id, 1, 999999999);
      if (!pedidoId) return erro("Número do pedido inválido");
      const pedido = db.prepare("SELECT * FROM pedidos WHERE id=?").get(pedidoId) as any;
      if (!pedido) return erro(`Pedido ${pedidoId} não existe`);
      if (pedido.estado !== "finalizado") return erro(`Pedido ${pedidoId} ainda não está pronto para entrega`);
      db.prepare("UPDATE pedidos SET estado='entregue',entregue_em=?,entregue_por=? WHERE id=?").run(new Date().toISOString(), usuario.id, pedidoId);
      registrar("pedido_entregue", usuario.id, `Pedido ${pedidoId} entregue por ${usuario.nome}`);
    } else return erro("Ação desconhecida");
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : "Erro ao salvar";
    return erro(mensagem, mensagem.includes("operação em andamento") || mensagem.includes("ainda não foi configurada") ? 409 : mensagem.includes("Sem internet") ? 502 : 500);
  }
  if (!["listar_copias_nuvem", "pagamentos_conferir", "sincronizar_agora", "restaurar_nuvem", "restaurar_tabelas_nuvem"].includes(acao)) agendarSincroniaAposAcao();
  avisar(acao === "criar_pedido" && respostaExtra.sem_cozinha ? "criar_pedido_sem_cozinha" : acao, usuario.nome);
  const sessaoRenovada = respostaExtra.sessao_token ? null : renovarSessaoSePreciso(tokenDaRequisicao(req));
  const res = NextResponse.json({ ...estado(usuarioPainel), ...(usuarioPainel.papel === "dono" ? { assinatura: assinaturaAtual() } : {}), ...respostaExtra, ...(sessaoRenovada ? { sessao_token: sessaoRenovada } : {}) });
  const tokenResposta = String(respostaExtra.sessao_token || sessaoRenovada || "");
  if (tokenResposta && req.cookies.get("codariafood_sessao")?.value) res.cookies.set("codariafood_sessao", tokenResposta, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
  return res;
}
