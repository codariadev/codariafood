import { NextRequest, NextResponse } from "next/server";
import { db, estado, hashPin, registrar, usuarioDaSessao, Papel } from "@/lib/db";
import { avisar } from "@/lib/eventos";

const erro = (mensagem: string, status = 400) => NextResponse.json({ erro: mensagem }, { status });
const texto = (v: unknown, max = 80) => String(v || "").trim().slice(0, max);
const inteiro = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

export async function POST(req: NextRequest) {
  const usuario = usuarioDaSessao(req.cookies.get("codariafood_sessao")?.value);
  if (!usuario) return erro("Faça login", 401);
  const corpo = await req.json().catch(() => ({}));
  const acao = texto(corpo.acao, 40);
  const somenteDono = ["salvar_area", "salvar_categoria", "salvar_item", "excluir_item", "salvar_usuario", "salvar_config"];
  if (somenteDono.includes(acao) && usuario.papel !== "dono") return erro("Só o dono pode fazer isso", 403);

  try {
    if (acao === "salvar_area") {
      const id = inteiro(corpo.id, 1, 999999);
      const nome = texto(corpo.nome, 40);
      const inicial = inteiro(corpo.numero_inicial, 1, 9999);
      const quantidade = inteiro(corpo.quantidade, 1, 500);
      if (!id || !nome || inicial === null || quantidade === null) return erro("Confira nome, número inicial e quantidade de mesas");
      const numeros = Array.from({ length: quantidade }, (_, i) => inicial + i);
      const conflito = db.prepare("SELECT numero FROM mesas WHERE area_id<>? AND numero IN (" + numeros.map(() => "?").join(",") + ") LIMIT 1").get(id, ...numeros) as { numero: number } | undefined;
      if (conflito) return erro(`A mesa ${conflito.numero} já existe em outra área`);
      const abertasFora = db.prepare("SELECT numero FROM mesas WHERE area_id=? AND estado<>'livre'").all(id) as { numero: number }[];
      const removida = abertasFora.find((m) => !numeros.includes(m.numero));
      if (removida) return erro(`A mesa ${removida.numero} está aberta e não pode sair da configuração`);
      db.exec("BEGIN");
      try {
        db.prepare("UPDATE areas SET nome=?,numero_inicial=?,quantidade=? WHERE id=?").run(nome, inicial, quantidade, id);
        db.prepare("DELETE FROM mesas WHERE area_id=? AND estado='livre'").run(id);
        for (const numero of numeros) db.prepare("INSERT OR IGNORE INTO mesas(area_id,numero) VALUES(?,?)").run(id, numero);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      registrar("area_alterada", usuario.id, `${nome}: mesas ${inicial} a ${inicial + quantidade - 1}`);
    } else if (acao === "salvar_categoria") {
      const nome = texto(corpo.nome, 40);
      if (!nome) return erro("Informe o nome da categoria");
      db.prepare("INSERT INTO categorias(nome,ordem) VALUES(?,(SELECT COALESCE(MAX(ordem),-1)+1 FROM categorias))").run(nome);
      registrar("categoria_criada", usuario.id, nome);
    } else if (acao === "salvar_item") {
      const id = inteiro(corpo.id, 0, 999999);
      const categoriaId = inteiro(corpo.categoria_id, 1, 999999);
      const nome = texto(corpo.nome, 80);
      const preco = inteiro(corpo.preco_centavos, 1, 10000000);
      if (id === null || !categoriaId || !nome || preco === null) return erro("Confira categoria, nome e preço do item");
      const opcionais = texto(corpo.opcionais, 300);
      const retiradas = texto(corpo.retiradas, 300);
      if (id > 0) db.prepare("UPDATE itens SET categoria_id=?,nome=?,preco_centavos=?,opcionais=?,retiradas=? WHERE id=?").run(categoriaId, nome, preco, opcionais, retiradas, id);
      else db.prepare("INSERT INTO itens(categoria_id,nome,preco_centavos,opcionais,retiradas) VALUES(?,?,?,?,?)").run(categoriaId, nome, preco, opcionais, retiradas);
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
      const ativo = corpo.ativo === false ? 0 : 1;
      if (id === null || !nome || !["dono", "recepcionista", "cozinha", "garcom"].includes(papel)) return erro("Confira nome e função");
      if (id === usuario.id && (!ativo || papel !== "dono")) return erro("Você não pode desativar nem rebaixar o próprio login de dono");
      const outros = db.prepare("SELECT id,pin_hash FROM usuarios WHERE ativo=1 AND id<>?").all(id) as { id: number; pin_hash: string }[];
      const { conferirPin } = await import("@/lib/db");
      if (pin && outros.some((u) => conferirPin(pin, u.pin_hash))) return erro("Este PIN já é de outra pessoa; cada login precisa de PIN próprio");
      if (id > 0) {
        if (pin && !/^\d{4,8}$/.test(pin)) return erro("PIN deve ter de 4 a 8 números");
        if (pin) db.prepare("UPDATE usuarios SET nome=?,papel=?,ativo=?,pin_hash=? WHERE id=?").run(nome, papel, ativo, hashPin(pin), id);
        else db.prepare("UPDATE usuarios SET nome=?,papel=?,ativo=? WHERE id=?").run(nome, papel, ativo, id);
      } else {
        if (!/^\d{4,8}$/.test(pin)) return erro("PIN deve ter de 4 a 8 números");
        db.prepare("INSERT INTO usuarios(nome,papel,pin_hash,ativo,criado_em) VALUES(?,?,?,?,?)").run(nome, papel, hashPin(pin), ativo, new Date().toISOString());
      }
      registrar("usuario_salvo", usuario.id, `${nome} (${papel})`);
    } else if (acao === "salvar_config") {
      const permitidas: Record<string, string[]> = {
        pagamento_modo: ["caixa", "mesa"],
        repasse_modo: ["compartilhado", "quem_abriu", "quem_entregou"],
        repasse_base: ["pedido", "mesa", "turno"],
        notificar: ["garcom", "pdv", "garcom_e_pdv"],
        impressora_pedidos: ["sim", "nao"],
        impressora_fechamento: ["sim", "nao"],
        fechamento_garcom: ["sim", "nao"],
      };
      const numericas: Record<string, [number, number]> = {
        repasse_percentual: [0, 100],
        cooldown_minutos: [0, 240],
        cooldown_teto_mesas: [0, 100],
      };
      for (const [chave, valor] of Object.entries(corpo.config || {})) {
        const v = texto(valor, 40);
        if (permitidas[chave] && !permitidas[chave].includes(v)) return erro(`Valor inválido em ${chave}`);
        if (numericas[chave]) {
          const n = inteiro(v, numericas[chave][0], numericas[chave][1]);
          if (n === null) return erro(`Valor inválido em ${chave}`);
        }
        if (!permitidas[chave] && !numericas[chave]) return erro(`Configuração desconhecida: ${chave}`);
        db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(chave, v);
      }
      registrar("config_alterada", usuario.id, "Configurações do estabelecimento atualizadas");
    } else if (["abrir_mesa", "checkout_mesa", "confirmar_checkout", "liberar_mesa"].includes(acao)) {
      if (!["dono", "recepcionista", "garcom"].includes(usuario.papel)) return erro("Cozinha não mexe no estado da mesa", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      if (!numero) return erro("Número de mesa inválido");
      const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as any;
      if (!mesa) return erro(`Mesa ${numero} não existe`);
      const agoraIso = new Date().toISOString();
      if (acao === "abrir_mesa") {
        if (mesa.estado === "limpeza") return erro(`Mesa ${numero} aguardando limpeza; libere após limpar antes de abrir nova comanda`);
        if (mesa.estado === "checkout") return erro(`Mesa ${numero} em checkout, aguardando confirmação do caixa`);
        if (mesa.estado !== "livre") return erro(`Mesa ${numero} já está aberta`);
        db.prepare("UPDATE mesas SET estado='aberta',aberta_por=?,aberta_em=?,checkout_por=NULL,checkout_em=NULL,checkout_total_centavos=NULL,checkout_confirmado_por=NULL,checkout_confirmado_em=NULL,liberada_por=NULL,liberada_em=NULL WHERE numero=?").run(usuario.id, agoraIso, numero);
        registrar("mesa_aberta", usuario.id, `Mesa ${numero} aberta por ${usuario.nome}`);
      } else if (acao === "checkout_mesa") {
        if (mesa.estado !== "aberta") return erro(`Mesa ${numero} não está aberta para checkout`);
        if (usuario.papel === "garcom") {
          if (mesa.aberta_por !== usuario.id) return erro("Garçom só faz checkout de mesa aberta no próprio login", 403);
          const cfg = Object.fromEntries((db.prepare("SELECT chave,valor FROM configuracoes WHERE chave IN ('pagamento_modo','fechamento_garcom')").all() as { chave: string; valor: string }[]).map((r) => [r.chave, r.valor]));
          if (cfg.pagamento_modo !== "mesa" || cfg.fechamento_garcom !== "sim") return erro("Checkout desta mesa é no caixa, conforme a configuração do dono", 403);
        }
        const pendentes = db.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE mesa_numero=? AND estado<>'entregue' AND feito_em>=?").get(numero, mesa.aberta_em) as { n: number };
        if (pendentes.n > 0) return erro(`Mesa ${numero} tem ${pendentes.n} pedido(s) ainda não entregue(s); checkout bloqueado`);
        const total = db.prepare("SELECT COALESCE(SUM(total_centavos),0) AS total FROM pedidos WHERE mesa_numero=? AND feito_em>=?").get(numero, mesa.aberta_em) as { total: number };
        if (usuario.papel === "garcom") {
          db.prepare("UPDATE mesas SET estado='checkout',checkout_por=?,checkout_em=?,checkout_total_centavos=? WHERE numero=?").run(usuario.id, agoraIso, total.total, numero);
          registrar("mesa_checkout", usuario.id, `Checkout da mesa ${numero} por ${usuario.nome}, aguardando confirmação do caixa`);
        } else {
          db.prepare("UPDATE mesas SET estado='limpeza',checkout_por=?,checkout_em=?,checkout_total_centavos=?,checkout_confirmado_por=?,checkout_confirmado_em=? WHERE numero=?").run(usuario.id, agoraIso, total.total, usuario.id, agoraIso, numero);
          registrar("mesa_checkout", usuario.id, `Checkout da mesa ${numero} por ${usuario.nome}; aguardando limpeza`);
        }
      } else if (acao === "confirmar_checkout") {
        if (usuario.papel === "garcom") return erro("Só o caixa confirma o checkout feito pelo garçom", 403);
        if (mesa.estado !== "checkout") return erro(`Mesa ${numero} não está aguardando confirmação de checkout`);
        db.prepare("UPDATE mesas SET estado='limpeza',checkout_confirmado_por=?,checkout_confirmado_em=? WHERE numero=?").run(usuario.id, agoraIso, numero);
        registrar("mesa_checkout_confirmado", usuario.id, `Checkout da mesa ${numero} confirmado por ${usuario.nome}; aguardando limpeza`);
      } else {
        if (mesa.estado === "aberta") return erro(`Mesa ${numero} ainda está aberta; faça o checkout antes de liberar`);
        if (mesa.estado === "checkout") return erro(`Mesa ${numero} em checkout; o caixa precisa confirmar antes da limpeza`);
        if (mesa.estado !== "limpeza") return erro(`Mesa ${numero} já está livre`);
        if (usuario.papel === "garcom" && mesa.aberta_por !== usuario.id) return erro("Garçom só libera após limpeza mesa aberta no próprio login", 403);
        db.prepare("UPDATE mesas SET estado='livre',liberada_por=?,liberada_em=? WHERE numero=?").run(usuario.id, agoraIso, numero);
        registrar("mesa_liberada", usuario.id, `Mesa ${numero} limpa e liberada por ${usuario.nome}`);
      }
    } else if (acao === "criar_pedido") {
      if (!["dono", "recepcionista", "garcom"].includes(usuario.papel)) return erro("Cozinha não lança pedido", 403);
      const numero = inteiro(corpo.numero, 1, 9999);
      if (!numero) return erro("Número de mesa inválido");
      const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as { estado: string; aberta_por: number | null } | undefined;
      if (!mesa) return erro(`Mesa ${numero} não existe`);
      if (mesa.estado === "limpeza") return erro(`Mesa ${numero} aguardando limpeza; não recebe pedido`);
      if (mesa.estado === "checkout") return erro(`Mesa ${numero} em checkout; não recebe pedido`);
      if (mesa.estado !== "aberta") return erro(`Mesa ${numero} está livre; abra a mesa antes de lançar pedido`);
      if (usuario.papel === "garcom" && mesa.aberta_por !== usuario.id) return erro("Garçom só lança pedido em mesa aberta no próprio login", 403);
      const linhas = Array.isArray(corpo.itens) ? corpo.itens.slice(0, 50) : [];
      if (!linhas.length) return erro("Adicione pelo menos um item ao pedido");
      const preparados: any[] = [];
      let total = 0;
      for (const linha of linhas) {
        const itemId = inteiro(linha.item_id, 1, 999999);
        const quantidade = inteiro(linha.quantidade, 1, 99);
        if (!itemId || !quantidade) return erro("Item ou quantidade inválida no pedido");
        const item = db.prepare("SELECT * FROM itens WHERE id=? AND ativo=1").get(itemId) as any;
        if (!item) return erro("Item não existe mais no cardápio");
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
      db.exec("BEGIN IMMEDIATE");
      let pedidoId = 0;
      try {
        const r = db.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em) VALUES(?,?,'feito',?,?)").run(numero, usuario.id, total, new Date().toISOString());
        pedidoId = Number(r.lastInsertRowid);
        for (const linha of preparados) db.prepare("INSERT INTO pedido_itens(pedido_id,item_id,nome,preco_centavos,quantidade,opcionais,retiradas,observacao) VALUES(?,?,?,?,?,?,?,?)").run(pedidoId, linha.item.id, linha.item.nome, linha.item.preco_centavos, linha.quantidade, linha.opcionais, linha.retiradas, linha.observacao);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      registrar("pedido_feito", usuario.id, `Pedido ${pedidoId} da mesa ${numero} lançado por ${usuario.nome}`);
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
    return erro(e instanceof Error ? e.message : "Erro ao salvar", 500);
  }
  avisar(acao, usuario.nome);
  return NextResponse.json(estado(usuario));
}
