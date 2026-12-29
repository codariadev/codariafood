import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { conferirSenha, configValor, criarComanda, db, dentroDoLimitePublico, origemRequisicao, registrar, selfServiceLiberado, usuarioSelfService } from "@/lib/db";
import { avisar } from "@/lib/eventos";
import { somenteDigitos } from "@/lib/telefone";
import { bloqueioAssinatura } from "@/lib/assinatura";
import { agendarSincroniaAposAcao } from "@/lib/sincronia";

const erro = (mensagem: string, status = 400) => NextResponse.json({ erro: mensagem }, { status });
const texto = (v: unknown, max = 80) => String(v || "").trim().slice(0, max);
const inteiro = (v: unknown, min: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

function mesaDoTablet(req: NextRequest) {
  const token = req.headers.get("x-tablet-token") || "";
  if (!token) return null;
  const hash = createHash("sha256").update(token).digest("hex");
  const vinculo = db.prepare("SELECT mesa_numero,token_hash FROM tablets_mesa WHERE token_hash=?").get(hash) as { mesa_numero: number; token_hash: string } | undefined;
  if (!vinculo) return null;
  const a = Buffer.from(hash);
  const b = Buffer.from(vinculo.token_hash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return vinculo.mesa_numero;
}

function estadoTablet(numero: number) {
  const mesa = db.prepare("SELECT numero,estado,cliente_nome,cliente_telefone,aberta_em,checkout_total_centavos,aguardando_pagamento_pdv,chamado_garcom_em,couvert_pessoas,couvert_valor_centavos FROM mesas WHERE numero=?").get(numero) as any;
  const pedidos = mesa?.aberta_em
    ? db.prepare("SELECT p.id,p.estado,p.total_centavos,p.feito_em FROM pedidos p WHERE p.mesa_numero=? AND p.feito_em>=? ORDER BY p.id").all(numero, mesa.aberta_em) as any[]
    : [];
  const itensPedidos = pedidos.length
    ? db.prepare(`SELECT pedido_id,nome,quantidade,preco_centavos,opcionais,retiradas,observacao FROM pedido_itens WHERE pedido_id IN (${pedidos.map(() => "?").join(",")}) ORDER BY id`).all(...pedidos.map((p) => p.id)) as any[]
    : [];
  const totalPedidos = pedidos.reduce((soma, p) => soma + p.total_centavos, 0);
  return {
    nome_estabelecimento: configValor("nome_estabelecimento", "CodariaFood"),
    mesa: {
      numero,
      estado: mesa?.estado || "livre",
      cliente_nome: mesa?.cliente_nome || "",
      cliente_telefone: mesa?.cliente_telefone || "",
      aguardando_pagamento_pdv: mesa?.aguardando_pagamento_pdv === 1,
      chamado_garcom: Boolean(mesa?.chamado_garcom_em),
      total_centavos: mesa?.estado === "checkout" && mesa?.checkout_total_centavos !== null && mesa?.checkout_total_centavos !== undefined
        ? mesa.checkout_total_centavos
        : totalPedidos + (mesa?.couvert_pessoas || 0) * (mesa?.couvert_valor_centavos || 0),
    },
    categorias: db.prepare("SELECT id,nome FROM categorias ORDER BY ordem,id").all(),
    itens: db.prepare("SELECT id,categoria_id,nome,preco_centavos,opcionais,retiradas,vai_cozinha,estoque_quantidade FROM itens WHERE ativo=1 ORDER BY nome").all(),
    controla_estoque: configValor("controla_estoque", "nao") === "sim",
    bloqueio_estoque: configValor("bloqueio_estoque", "nao") === "sim",
    pedidos: pedidos.map((p) => ({ ...p, itens: itensPedidos.filter((i) => i.pedido_id === p.id) })),
  };
}

export async function GET(req: NextRequest) {
  const liberado = selfServiceLiberado();
  if (!liberado.liberado) return erro(liberado.motivo, 403);
  const numero = mesaDoTablet(req);
  if (!numero) return erro("Tablet não vinculado a nenhuma mesa. Peça para a equipe vincular este aparelho.", 401);
  return NextResponse.json(estadoTablet(numero));
}

export async function POST(req: NextRequest) {
  const corpo = await req.json().catch(() => ({}));
  const acao = texto(corpo.acao, 40);
  const tabletChave = createHash("sha256").update(req.headers.get("x-tablet-token") || "").digest("hex").slice(0, 16);
  if (!dentroDoLimitePublico(`tablet:${origemRequisicao(req)}:${tabletChave}`, 120, 60000)) return erro("Muitas tentativas. Espere um minuto e tente de novo.", 429);

  if (acao === "sair_modo") {
    const login = texto(corpo.login, 80).toLowerCase();
    const senha = String(corpo.senha || "");
    const candidato = login
      ? db.prepare("SELECT id,nome,papel,senha_hash FROM usuarios WHERE lower(login)=? AND ativo=1 AND senha_hash IS NOT NULL AND senha_hash<>''").get(login) as any
      : null;
    if (!candidato || !conferirSenha(senha, candidato.senha_hash)) return erro("Sair do modo tablet só com login e senha da equipe. Confira e tente de novo.", 401);
    registrar("tablet_saiu_modo", candidato.id, `${candidato.nome} saiu do modo tablet self-service`);
    return NextResponse.json({ ok: true });
  }

  const liberado = selfServiceLiberado();
  if (!liberado.liberado) return erro(liberado.motivo, 403);
  const numero = mesaDoTablet(req);
  if (!numero) return erro("Tablet não vinculado a nenhuma mesa. Peça para a equipe vincular este aparelho.", 401);
  const mesa = db.prepare("SELECT * FROM mesas WHERE numero=?").get(numero) as any;
  if (!mesa) return erro("Mesa do tablet não existe mais", 404);
  const self = usuarioSelfService();
  const agoraIso = new Date().toISOString();

  try {
    if (acao === "abrir_mesa_cliente") {
      const bloqueio = bloqueioAssinatura();
      if (bloqueio) return erro(bloqueio, 402);
      const nome = texto(corpo.nome, 60);
      const telefone = somenteDigitos(texto(corpo.telefone, 30)).slice(0, 13);
      if (!nome) return erro("Informe seu nome para abrir a mesa");
      if (telefone.length < 10) return erro("Informe seu telefone com DDD para abrir a mesa");
      if (mesa.estado === "aberta") return NextResponse.json({ ...estadoTablet(numero), ja_aberta: true });
      if (mesa.estado !== "livre") return erro("Esta mesa ainda está sendo encerrada pela equipe. Chame um garçom, por favor.");
      const turno = db.prepare("SELECT couvert_centavos FROM turnos_caixa WHERE fechado_em IS NULL ORDER BY id DESC LIMIT 1").get() as { couvert_centavos: number } | undefined;
      const couvertValor = turno?.couvert_centavos || 0;
      db.prepare("UPDATE mesas SET estado='aberta',aberta_por=?,aberta_em=?,cliente_nome=?,cliente_telefone=?,cliente_endereco='',entrega_estado='',taxa_entrega_centavos=0,couvert_pessoas=?,couvert_valor_centavos=?,checkout_por=NULL,checkout_em=NULL,checkout_total_centavos=NULL,checkout_confirmado_por=NULL,checkout_confirmado_em=NULL,liberada_por=NULL,liberada_em=NULL,aguardando_pagamento_pdv=0,chamado_garcom_em=NULL WHERE numero=?")
        .run(self.id, agoraIso, nome, telefone, couvertValor > 0 ? 1 : 0, couvertValor, numero);
      criarComanda(numero, self.id, agoraIso);
      registrar("mesa_aberta_self_service", self.id, `Mesa ${numero} aberta pelo cliente no tablet self-service: ${nome} · ${telefone}`);
      avisar("abrir_mesa", "Self-service");
      agendarSincroniaAposAcao();
      return NextResponse.json(estadoTablet(numero));
    }

    if (acao === "criar_pedido") {
      const bloqueio = bloqueioAssinatura();
      if (bloqueio) return erro(bloqueio, 402);
      const clienteUuid = texto(corpo.cliente_uuid, 64) || null;
      const feitoEmBruto = corpo.feito_em && Number.isFinite(new Date(String(corpo.feito_em)).getTime()) ? new Date(String(corpo.feito_em)).toISOString() : agoraIso;
      if (clienteUuid) {
        const existente = db.prepare("SELECT id FROM pedidos WHERE cliente_uuid=?").get(clienteUuid) as { id: number } | undefined;
        if (existente) return NextResponse.json({ ...estadoTablet(numero), pedido_id: existente.id, duplicado: true });
        const conflitoExistente = db.prepare("SELECT id,motivo FROM pedidos_conflito WHERE cliente_uuid=? AND estado='pendente'").get(clienteUuid) as { id: number; motivo: string } | undefined;
        if (conflitoExistente) return NextResponse.json({ ...estadoTablet(numero), conflito: true, conflito_id: conflitoExistente.id, motivo_conflito: conflitoExistente.motivo });
      }
      const guardarConflito = (motivo: string) => {
        const itensBrutos = Array.isArray(corpo.itens) ? corpo.itens.slice(0, 50).map((linha: any) => ({
          item_id: inteiro(linha?.item_id, 1, 999999),
          nome: texto(linha?.nome, 80),
          preco_centavos: inteiro(linha?.preco_centavos, 0, 99999999) ?? 0,
          quantidade: inteiro(linha?.quantidade, 1, 99) ?? 1,
          opcionais: Array.isArray(linha?.opcionais) ? linha.opcionais.map((v: unknown) => texto(v, 60)).filter(Boolean) : [],
          retiradas: Array.isArray(linha?.retiradas) ? linha.retiradas.map((v: unknown) => texto(v, 60)).filter(Boolean) : [],
          observacao: texto(linha?.observacao, 160),
        })) : [];
        const uuid = clienteUuid || `tablet-${Date.now()}-${Math.random().toString(16).slice(2)}`;
        db.prepare("INSERT OR IGNORE INTO pedidos_conflito(cliente_uuid,mesa_numero,garcom_id,garcom_nome,itens,feito_em,motivo,criado_em) VALUES(?,?,?,?,?,?,?,?)")
          .run(uuid, numero, self.id, `Self-service · ${mesa.cliente_nome || `Mesa ${numero}`}`, JSON.stringify(itensBrutos), feitoEmBruto, motivo, agoraIso);
        const conflito = db.prepare("SELECT id FROM pedidos_conflito WHERE cliente_uuid=?").get(uuid) as { id: number };
        registrar("pedido_conflito", self.id, `Pedido self-service da mesa ${numero} foi para decisão do caixa: ${motivo}`);
        avisar("pedido_conflito", "Self-service");
        return NextResponse.json({ ...estadoTablet(numero), conflito: true, conflito_id: conflito.id, motivo_conflito: motivo });
      };
      if (mesa.estado !== "aberta") {
        const motivo = `Mesa ${numero} já estava ${mesa.estado === "checkout" ? "fechada aguardando pagamento" : "encerrada"} quando o pedido do tablet chegou`;
        if (corpo.da_fila_offline === true) return guardarConflito(motivo);
        return erro("Abra a mesa com seu nome e telefone antes de pedir");
      }
      const linhas = Array.isArray(corpo.itens) ? corpo.itens.slice(0, 50) : [];
      if (!linhas.length) return erro("Escolha pelo menos um item");
      const preparados: any[] = [];
      let total = 0;
      for (const linha of linhas) {
        const itemId = inteiro(linha.item_id, 1, 999999);
        const quantidade = inteiro(linha.quantidade, 1, 99);
        if (!itemId || !quantidade) {
          if (corpo.da_fila_offline === true) return guardarConflito("Item ou quantidade inválida no pedido do tablet");
          return erro("Item ou quantidade inválida no pedido");
        }
        const item = db.prepare("SELECT * FROM itens WHERE id=? AND ativo=1").get(itemId) as any;
        if (!item) {
          if (corpo.da_fila_offline === true) return guardarConflito(`"${texto(linha.nome, 80) || "Item"}" não existe mais no cardápio quando o pedido do tablet chegou`);
          return erro("Item não existe mais no cardápio");
        }
        const permitidos = (lista: string) => lista.split(",").map((x) => x.trim()).filter(Boolean);
        preparados.push({
          item,
          quantidade,
          opcionais: (Array.isArray(linha.opcionais) ? linha.opcionais : []).filter((v: string) => permitidos(item.opcionais).includes(v)).join(", "),
          retiradas: (Array.isArray(linha.retiradas) ? linha.retiradas : []).filter((v: string) => permitidos(item.retiradas).includes(v)).join(", "),
          observacao: texto(linha.observacao, 160),
        });
        total += item.preco_centavos * quantidade;
      }
      if (configValor("controla_estoque", "nao") === "sim" && configValor("bloqueio_estoque", "nao") === "sim") {
        const porItem = new Map<number, number>();
        for (const linha of preparados) porItem.set(linha.item.id, (porItem.get(linha.item.id) || 0) + linha.quantidade);
        for (const [itemId, quantidade] of porItem) {
          const itemAtual = db.prepare("SELECT nome,estoque_quantidade FROM itens WHERE id=?").get(itemId) as any;
          if (itemAtual?.estoque_quantidade !== null && itemAtual?.estoque_quantidade !== undefined && itemAtual.estoque_quantidade < quantidade) {
            if (corpo.da_fila_offline === true) return guardarConflito(`${itemAtual.nome} está sem estoque suficiente quando o pedido do tablet chegou`);
            return erro(`${itemAtual.nome} está sem estoque suficiente`);
          }
        }
      }
      const feitoEm = feitoEmBruto < mesa.aberta_em ? mesa.aberta_em : feitoEmBruto;
      const temCozinha = preparados.some((linha) => linha.item.vai_cozinha !== 0);
      db.exec("BEGIN IMMEDIATE");
      try {
        const r = temCozinha
          ? db.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em,cliente_uuid,origem) VALUES(?,?,'feito',?,?,?,'self_service')").run(numero, self.id, total, feitoEm, clienteUuid)
          : db.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em,finalizado_em,finalizado_por,cliente_uuid,origem) VALUES(?,?,'finalizado',?,?,?,?,?,'self_service')").run(numero, self.id, total, feitoEm, feitoEm, self.id, clienteUuid);
        const pedidoId = Number(r.lastInsertRowid);
        for (const linha of preparados) {
          db.prepare("INSERT INTO pedido_itens(pedido_id,item_id,nome,preco_centavos,quantidade,opcionais,retiradas,observacao,vai_cozinha) VALUES(?,?,?,?,?,?,?,?,?)")
            .run(pedidoId, linha.item.id, linha.item.nome, linha.item.preco_centavos, linha.quantidade, linha.opcionais, linha.retiradas, linha.observacao, linha.item.vai_cozinha === 0 ? 0 : 1);
          if (configValor("controla_estoque", "nao") === "sim" && linha.item.estoque_quantidade !== null && linha.item.estoque_quantidade !== undefined) {
            db.prepare("UPDATE itens SET estoque_quantidade=estoque_quantidade-? WHERE id=?").run(linha.quantidade, linha.item.id);
          }
        }
        db.exec("COMMIT");
        registrar("pedido_self_service", self.id, `Pedido ${pedidoId} self-service da mesa ${numero} (${mesa.cliente_nome || "cliente"})`);
        avisar("criar_pedido", "Self-service");
        agendarSincroniaAposAcao();
        return NextResponse.json({ ...estadoTablet(numero), pedido_id: pedidoId });
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }

    if (acao === "chamar_garcom") {
      if (mesa.estado !== "aberta") return erro("Abra a mesa antes de chamar o garçom");
      db.prepare("UPDATE mesas SET chamado_garcom_em=? WHERE numero=?").run(agoraIso, numero);
      registrar("chamado_garcom", self.id, `Cliente da mesa ${numero} (${mesa.cliente_nome || "self-service"}) chamou o garçom pelo tablet`);
      avisar("chamado_garcom", "Self-service");
      agendarSincroniaAposAcao();
      return NextResponse.json(estadoTablet(numero));
    }

    if (acao === "fechar_conta") {
      if (mesa.estado === "checkout" && mesa.aguardando_pagamento_pdv === 1) return NextResponse.json({ ...estadoTablet(numero), ja_fechada: true });
      if (mesa.estado !== "aberta") return erro("Esta mesa não está aberta para fechar a conta");
      const baseTotal = db.prepare("SELECT COALESCE(SUM(total_centavos),0) AS total FROM pedidos WHERE mesa_numero=? AND feito_em>=?").get(numero, mesa.aberta_em) as { total: number };
      const total = baseTotal.total + (mesa.couvert_pessoas || 0) * (mesa.couvert_valor_centavos || 0);
      db.prepare("UPDATE mesas SET estado='checkout',checkout_por=?,checkout_em=?,checkout_total_centavos=?,aguardando_pagamento_pdv=1,chamado_garcom_em=NULL WHERE numero=?")
        .run(self.id, agoraIso, total, numero);
      registrar("mesa_fechada_self_service", self.id, `Mesa ${numero} fechada pelo cliente no tablet (${mesa.cliente_nome || "self-service"} · ${mesa.cliente_telefone || ""}), aguardando pagamento no PDV`);
      avisar("mesa_fechada_self_service", "Self-service");
      agendarSincroniaAposAcao();
      return NextResponse.json(estadoTablet(numero));
    }

    return erro("Ação desconhecida no tablet");
  } catch (e) {
    return erro(e instanceof Error ? e.message : "Erro no tablet", 500);
  }
}
