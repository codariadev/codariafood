import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual, createHmac, createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";

export type Papel = "dono" | "recepcionista" | "cozinha" | "garcom";
export type Usuario = { id: number; nome: string; papel: Papel; ativo: number };

const dir = path.join(process.cwd(), "data");
mkdirSync(dir, { recursive: true });
export const db = new DatabaseSync(path.join(dir, "codariafood.db"));
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000;");
db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, papel TEXT NOT NULL, pin_hash TEXT NOT NULL, ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS areas (id INTEGER PRIMARY KEY, nome TEXT NOT NULL UNIQUE, numero_inicial INTEGER NOT NULL, quantidade INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mesas (id INTEGER PRIMARY KEY, area_id INTEGER NOT NULL REFERENCES areas(id), numero INTEGER NOT NULL UNIQUE, estado TEXT NOT NULL DEFAULT 'livre', aberta_por INTEGER REFERENCES usuarios(id), aberta_em TEXT, checkout_por INTEGER REFERENCES usuarios(id), checkout_em TEXT, checkout_total_centavos INTEGER, checkout_confirmado_por INTEGER REFERENCES usuarios(id), checkout_confirmado_em TEXT, liberada_por INTEGER REFERENCES usuarios(id), liberada_em TEXT);
CREATE TABLE IF NOT EXISTS categorias (id INTEGER PRIMARY KEY, nome TEXT NOT NULL UNIQUE, ordem INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS itens (id INTEGER PRIMARY KEY, categoria_id INTEGER NOT NULL REFERENCES categorias(id), nome TEXT NOT NULL, preco_centavos INTEGER NOT NULL, ativo INTEGER NOT NULL DEFAULT 1, opcionais TEXT NOT NULL DEFAULT '', retiradas TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS configuracoes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY, tipo TEXT NOT NULL, usuario_id INTEGER, detalhe TEXT NOT NULL, criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pedidos (id INTEGER PRIMARY KEY, mesa_numero INTEGER NOT NULL, garcom_id INTEGER NOT NULL REFERENCES usuarios(id), estado TEXT NOT NULL DEFAULT 'feito', total_centavos INTEGER NOT NULL DEFAULT 0, feito_em TEXT NOT NULL, preparo_em TEXT, preparo_por INTEGER REFERENCES usuarios(id), finalizado_em TEXT, finalizado_por INTEGER REFERENCES usuarios(id), entregue_em TEXT, entregue_por INTEGER REFERENCES usuarios(id));
CREATE TABLE IF NOT EXISTS pedido_itens (id INTEGER PRIMARY KEY, pedido_id INTEGER NOT NULL REFERENCES pedidos(id), item_id INTEGER, nome TEXT NOT NULL, preco_centavos INTEGER NOT NULL, quantidade INTEGER NOT NULL DEFAULT 1, opcionais TEXT NOT NULL DEFAULT '', retiradas TEXT NOT NULL DEFAULT '', observacao TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS comandas (id INTEGER PRIMARY KEY, mesa_numero INTEGER NOT NULL, aberta_por INTEGER REFERENCES usuarios(id), aberta_em TEXT NOT NULL, versao INTEGER NOT NULL DEFAULT 1, token_hash TEXT NOT NULL DEFAULT '', checkout_em TEXT, expira_em TEXT);
CREATE TABLE IF NOT EXISTS pagamentos (id INTEGER PRIMARY KEY, mesa_numero INTEGER NOT NULL, comanda_id INTEGER REFERENCES comandas(id), subtotal_centavos INTEGER NOT NULL, desconto_centavos INTEGER NOT NULL DEFAULT 0, acrescimo_centavos INTEGER NOT NULL DEFAULT 0, total_centavos INTEGER NOT NULL, forma TEXT NOT NULL, recebido_centavos INTEGER, troco_centavos INTEGER, itens_adicionados TEXT NOT NULL DEFAULT '[]', usuario_id INTEGER REFERENCES usuarios(id), criado_em TEXT NOT NULL);
`);
const colunasMesas = new Set((db.prepare("PRAGMA table_info(mesas)").all() as { name: string }[]).map((c) => c.name));
for (const [coluna, tipo] of [["checkout_por", "INTEGER REFERENCES usuarios(id)"], ["checkout_em", "TEXT"], ["checkout_total_centavos", "INTEGER"], ["checkout_confirmado_por", "INTEGER REFERENCES usuarios(id)"], ["checkout_confirmado_em", "TEXT"], ["liberada_por", "INTEGER REFERENCES usuarios(id)"], ["liberada_em", "TEXT"], ["comanda_id", "INTEGER REFERENCES comandas(id)"]] as const) {
  if (!colunasMesas.has(coluna)) db.exec(`ALTER TABLE mesas ADD COLUMN ${coluna} ${tipo}`);
}
const colunasPedidos = new Set((db.prepare("PRAGMA table_info(pedidos)").all() as { name: string }[]).map((c) => c.name));
if (!colunasPedidos.has("cliente_uuid")) db.exec("ALTER TABLE pedidos ADD COLUMN cliente_uuid TEXT");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS pedidos_cliente_uuid ON pedidos(cliente_uuid) WHERE cliente_uuid IS NOT NULL");

export function hashPin(pin: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pin, salt, 64).toString("hex")}`;
}
export function conferirPin(pin: string, guardado: string) {
  const [salt, hash] = guardado.split(":");
  const calculado = scryptSync(pin, salt, 64);
  return timingSafeEqual(calculado, Buffer.from(hash, "hex"));
}
const agora = () => new Date().toISOString();
export function registrar(tipo: string, usuarioId: number | null, detalhe: string) {
  db.prepare("INSERT INTO eventos(tipo,usuario_id,detalhe,criado_em) VALUES(?,?,?,?)").run(tipo, usuarioId, detalhe, agora());
}
function semear() {
  db.exec("BEGIN IMMEDIATE");
  try {
  const total = db.prepare("SELECT COUNT(*) AS n FROM usuarios").get() as { n: number };
  if (total.n > 0) { db.exec("COMMIT"); return; }
  const usuarios: [string, Papel, string][] = [
    ["Dono", "dono", "1000"],
    ["Recepção", "recepcionista", "2000"],
    ["Cozinha", "cozinha", "3000"],
    ["Garçom 1", "garcom", "4001"],
    ["Garçom 2", "garcom", "4002"],
  ];
  for (const [nome, papel, pin] of usuarios) {
    db.prepare("INSERT INTO usuarios(nome,papel,pin_hash,criado_em) VALUES(?,?,?,?)").run(nome, papel, hashPin(pin), agora());
  }
  const areas: [string, number, number][] = [["Interna", 1, 20], ["Externa", 21, 15]];
  for (const [nome, inicial, quantidade] of areas) {
    const r = db.prepare("INSERT INTO areas(nome,numero_inicial,quantidade) VALUES(?,?,?)").run(nome, inicial, quantidade);
    for (let i = 0; i < quantidade; i++) db.prepare("INSERT INTO mesas(area_id,numero) VALUES(?,?)").run(r.lastInsertRowid, inicial + i);
  }
  const categorias: [string, [string, number, string, string][]][] = [
    ["Pratos", [["Xis salada", 2800, "bacon, ovo, queijo extra", "cebola, tomate, alface"], ["Prato feito", 3200, "ovo frito, fritas", "feijão, salada"]]],
    ["Bebidas", [["Refrigerante lata", 700, "", "gelo"], ["Suco natural", 1200, "", "açúcar, gelo"]]],
    ["Sobremesas", [["Pudim", 1400, "calda extra", ""]]],
  ];
  categorias.forEach(([nome, itens], ordem) => {
    const r = db.prepare("INSERT INTO categorias(nome,ordem) VALUES(?,?)").run(nome, ordem);
    for (const [item, preco, opcionais, retiradas] of itens) {
      db.prepare("INSERT INTO itens(categoria_id,nome,preco_centavos,opcionais,retiradas) VALUES(?,?,?,?,?)").run(r.lastInsertRowid, item, preco, opcionais, retiradas);
    }
  });
  const config: Record<string, string> = {
    pagamento_modo: "caixa",
    repasse_modo: "compartilhado",
    repasse_base: "mesa",
    repasse_percentual: "10",
    cooldown_minutos: "5",
    cooldown_teto_mesas: "6",
    notificar: "garcom_e_pdv",
    impressora_pedidos: "nao",
    impressora_fechamento: "sim",
    fechamento_garcom: "nao",
  };
  for (const [chave, valor] of Object.entries(config)) db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?)").run(chave, valor);
  registrar("sistema_iniciado", null, "Base criada com usuários, mesas e cardápio de exemplo");
  db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
}
semear();

const segredo = process.env.SESSION_SECRET || "codariafood-local-troque-esta-chave";
export function criarSessao(usuario: Usuario) {
  const corpo = Buffer.from(JSON.stringify({ id: usuario.id, exp: Date.now() + 12 * 60 * 60 * 1000 })).toString("base64url");
  const assinatura = createHmac("sha256", segredo).update(corpo).digest("base64url");
  return `${corpo}.${assinatura}`;
}
export function usuarioDaSessao(cookie: string | undefined): Usuario | null {
  if (!cookie) return null;
  const [corpo, assinatura] = cookie.split(".");
  if (!corpo || !assinatura) return null;
  const esperada = createHmac("sha256", segredo).update(corpo).digest("base64url");
  if (assinatura.length !== esperada.length || !timingSafeEqual(Buffer.from(assinatura), Buffer.from(esperada))) return null;
  try {
    const dados = JSON.parse(Buffer.from(corpo, "base64url").toString());
    if (dados.exp < Date.now()) return null;
    return (db.prepare("SELECT id,nome,papel,ativo FROM usuarios WHERE id=? AND ativo=1").get(dados.id) as Usuario) || null;
  } catch { return null; }
}
export const rotasTesteAtivas = () => process.env.CODARIAFOOD_ROTAS_TESTE === "1";
export const papeisDaRota: Record<string, Papel[]> = {
  dono: ["dono"],
  pdv: ["dono", "recepcionista"],
  cozinha: ["cozinha"],
  garcom: ["garcom"],
};
export function usuarioDaRequisicao(req: { headers: Headers; cookies: { get(nome: string): { value: string } | undefined }; nextUrl?: URL }) {
  const rota = req.headers.get("x-codariafood-rota") || req.nextUrl?.searchParams.get("rota") || "";
  const autorizacao = req.headers.get("authorization") || "";
  const token = autorizacao.startsWith("Bearer ") ? autorizacao.slice(7) : req.nextUrl?.searchParams.get("token") || undefined;
  const usuario = usuarioDaSessao(token || req.cookies.get("codariafood_sessao")?.value);
  if (!usuario) return null;
  if (rota && rota !== "geral") {
    if (!rotasTesteAtivas()) return null;
    if (!papeisDaRota[rota]?.includes(usuario.papel)) return null;
  }
  return usuario;
}
export type Comanda = { id: number; mesa_numero: number; aberta_por: number | null; aberta_em: string; versao: number; token_hash: string; checkout_em: string | null; expira_em: string | null };
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export function tokenDaComanda(comanda: Pick<Comanda, "id" | "versao">) {
  const assinatura = createHmac("sha256", segredo).update(`comanda:${comanda.id}:${comanda.versao}`).digest("base64url");
  return `${comanda.id}.${comanda.versao}.${assinatura}`;
}
export function criarComanda(mesaNumero: number, usuarioId: number, abertaEm: string) {
  const r = db.prepare("INSERT INTO comandas(mesa_numero,aberta_por,aberta_em) VALUES(?,?,?)").run(mesaNumero, usuarioId, abertaEm);
  const id = Number(r.lastInsertRowid);
  const token = tokenDaComanda({ id, versao: 1 });
  db.prepare("UPDATE comandas SET token_hash=? WHERE id=?").run(hashToken(token), id);
  db.prepare("UPDATE mesas SET comanda_id=? WHERE numero=?").run(id, mesaNumero);
  return token;
}
export function regenerarComanda(comandaId: number) {
  db.prepare("UPDATE comandas SET versao=versao+1 WHERE id=?").run(comandaId);
  const comanda = db.prepare("SELECT * FROM comandas WHERE id=?").get(comandaId) as Comanda;
  const token = tokenDaComanda(comanda);
  db.prepare("UPDATE comandas SET token_hash=? WHERE id=?").run(hashToken(token), comandaId);
  return token;
}
export function marcarCheckoutComanda(comandaId: number | null, checkoutEm: string) {
  if (!comandaId) return;
  const segundos = Number(process.env.CODARIAFOOD_COMANDA_EXPIRA_SEGUNDOS || 600);
  const expira = new Date(new Date(checkoutEm).getTime() + (Number.isFinite(segundos) && segundos > 0 ? segundos : 600) * 1000).toISOString();
  db.prepare("UPDATE comandas SET checkout_em=?,expira_em=? WHERE id=?").run(checkoutEm, expira, comandaId);
}
export function comandaPorToken(token: string): { comanda: Comanda } | { encerrada: true } | null {
  const partes = String(token || "").split(".");
  if (partes.length !== 3) return null;
  const id = Number(partes[0]);
  const versao = Number(partes[1]);
  if (!Number.isInteger(id) || !Number.isInteger(versao) || id < 1 || versao < 1) return null;
  const comanda = db.prepare("SELECT * FROM comandas WHERE id=?").get(id) as Comanda | undefined;
  if (!comanda || comanda.versao !== versao) return null;
  const esperado = tokenDaComanda(comanda);
  if (token.length !== esperado.length || !timingSafeEqual(Buffer.from(token), Buffer.from(esperado))) return null;
  if (hashToken(token) !== comanda.token_hash) return null;
  if (comanda.expira_em && new Date(comanda.expira_em).getTime() <= Date.now()) return { encerrada: true };
  return { comanda };
}
export function dadosComandaPublica(comanda: Comanda) {
  const mesa = db.prepare("SELECT m.numero,m.estado,a.nome AS area FROM mesas m JOIN areas a ON a.id=m.area_id WHERE m.numero=?").get(comanda.mesa_numero) as any;
  const pedidosBrutos = db.prepare("SELECT id,estado,total_centavos,feito_em,preparo_em,finalizado_em,entregue_em FROM pedidos WHERE mesa_numero=? AND feito_em>=? ORDER BY id").all(comanda.mesa_numero, comanda.aberta_em) as any[];
  const itens = db.prepare("SELECT pi.pedido_id,pi.nome,pi.preco_centavos,pi.quantidade,pi.opcionais,pi.retiradas,pi.observacao FROM pedido_itens pi JOIN pedidos p ON p.id=pi.pedido_id WHERE p.mesa_numero=? AND p.feito_em>=? ORDER BY pi.id").all(comanda.mesa_numero, comanda.aberta_em) as any[];
  const pedidos = pedidosBrutos.map((p) => ({ ...p, itens: itens.filter((i) => i.pedido_id === p.id) }));
  return {
    mesa_numero: comanda.mesa_numero,
    area: mesa?.area || "",
    estado_mesa: mesa?.estado || "",
    aberta_em: comanda.aberta_em,
    checkout_em: comanda.checkout_em,
    expira_em: comanda.expira_em,
    total_centavos: pedidos.reduce((soma, p) => soma + p.total_centavos, 0),
    pedidos,
  };
}
const acessosPublicos = new Map<string, { inicio: number; total: number }>();
export function dentroDoLimitePublico(chave: string, maximo: number, janelaMs = 60000) {
  const agoraMs = Date.now();
  const atual = acessosPublicos.get(chave);
  if (!atual || agoraMs - atual.inicio >= janelaMs) {
    acessosPublicos.set(chave, { inicio: agoraMs, total: 1 });
    return true;
  }
  atual.total += 1;
  return atual.total <= maximo;
}
export function estado(usuario: Usuario) {
  const config = Object.fromEntries((db.prepare("SELECT chave,valor FROM configuracoes").all() as { chave: string; valor: string }[]).map((r) => [r.chave, r.valor]));
  const pedidosBrutos = db.prepare(`SELECT p.*, g.nome AS garcom_nome, pp.nome AS preparo_por_nome, fp.nome AS finalizado_por_nome, ep.nome AS entregue_por_nome FROM pedidos p JOIN usuarios g ON g.id=p.garcom_id LEFT JOIN usuarios pp ON pp.id=p.preparo_por LEFT JOIN usuarios fp ON fp.id=p.finalizado_por LEFT JOIN usuarios ep ON ep.id=p.entregue_por WHERE p.estado<>'entregue' OR p.entregue_em >= datetime('now','-1 day') ORDER BY p.id`).all() as any[];
  const itensPedido = db.prepare("SELECT * FROM pedido_itens ORDER BY id").all() as any[];
  const pedidos = pedidosBrutos.map((p) => ({ ...p, itens: itensPedido.filter((i) => i.pedido_id === p.id) }));
  if (usuario.papel === "cozinha") {
    return { usuario, areas: [], mesas: [], categorias: [], itens: [], config, usuarios: [], pedidos: pedidos.filter((p) => p.estado === "feito" || p.estado === "preparo" || p.estado === "finalizado") };
  }
  const areas = db.prepare("SELECT * FROM areas ORDER BY id").all();
  const mesas = db.prepare("SELECT m.*, a.nome AS area, u.nome AS aberta_por_nome, cu.nome AS checkout_por_nome, ccu.nome AS checkout_confirmado_por_nome, lu.nome AS liberada_por_nome FROM mesas m JOIN areas a ON a.id=m.area_id LEFT JOIN usuarios u ON u.id=m.aberta_por LEFT JOIN usuarios cu ON cu.id=m.checkout_por LEFT JOIN usuarios ccu ON ccu.id=m.checkout_confirmado_por LEFT JOIN usuarios lu ON lu.id=m.liberada_por ORDER BY m.numero").all() as any[];
  for (const mesa of mesas) {
    const daMesa = pedidos.filter((p) => p.mesa_numero === mesa.numero && (!mesa.aberta_em || p.feito_em >= mesa.aberta_em));
    mesa.total_centavos = mesa.checkout_total_centavos ?? daMesa.reduce((soma, p) => soma + p.total_centavos, 0);
    mesa.pedidos_abertos = daMesa.filter((p) => p.estado !== "entregue").length;
    mesa.pedidos_prontos = daMesa.filter((p) => p.estado === "finalizado").length;
  }
  const categorias = db.prepare("SELECT * FROM categorias ORDER BY ordem,nome").all();
  const itens = db.prepare("SELECT * FROM itens WHERE ativo=1 ORDER BY nome").all();
  const usuarios = usuario.papel === "dono" ? db.prepare("SELECT id,nome,papel,ativo FROM usuarios ORDER BY papel,nome").all() : [];
  const pedidosVisiveis = usuario.papel === "garcom" ? pedidos.filter((p) => mesas.some((m) => m.numero === p.mesa_numero && m.estado !== "livre") || p.garcom_id === usuario.id) : pedidos;
  const base = { usuario, areas, mesas, categorias, itens, config, usuarios, pedidos: pedidosVisiveis };
  if (usuario.papel !== "dono") return base;
  return { ...base, financeiro: financeiroDono(), relatorios: relatoriosDono() };
}

function inicioDoPeriodo(dias: number) {
  const data = new Date();
  data.setHours(0, 0, 0, 0);
  data.setDate(data.getDate() - (dias - 1));
  return data.toISOString();
}
function resumoPagamentos(linhas: any[]) {
  const porForma: Record<string, { total_centavos: number; quantidade: number }> = {
    dinheiro: { total_centavos: 0, quantidade: 0 },
    cartao: { total_centavos: 0, quantidade: 0 },
    pix: { total_centavos: 0, quantidade: 0 },
  };
  let total = 0;
  let subtotal = 0;
  let desconto = 0;
  let acrescimo = 0;
  for (const linha of linhas) {
    total += linha.total_centavos;
    subtotal += linha.subtotal_centavos;
    desconto += linha.desconto_centavos;
    acrescimo += linha.acrescimo_centavos;
    if (!porForma[linha.forma]) porForma[linha.forma] = { total_centavos: 0, quantidade: 0 };
    porForma[linha.forma].total_centavos += linha.total_centavos;
    porForma[linha.forma].quantidade += 1;
  }
  return {
    total_centavos: total,
    subtotal_centavos: subtotal,
    desconto_centavos: desconto,
    acrescimo_centavos: acrescimo,
    checkouts: linhas.length,
    ticket_medio_centavos: linhas.length ? Math.round(total / linhas.length) : 0,
    por_forma: porForma,
  };
}
function financeiroDono() {
  const linhas = db.prepare("SELECT p.id,p.mesa_numero,p.subtotal_centavos,p.desconto_centavos,p.acrescimo_centavos,p.total_centavos,p.forma,p.recebido_centavos,p.troco_centavos,p.criado_em,u.nome AS usuario_nome FROM pagamentos p LEFT JOIN usuarios u ON u.id=p.usuario_id WHERE p.criado_em>=? ORDER BY p.id DESC").all(inicioDoPeriodo(30)) as any[];
  const desde = (dias: number) => linhas.filter((linha) => linha.criado_em >= inicioDoPeriodo(dias));
  return {
    periodos: {
      hoje: resumoPagamentos(desde(1)),
      "7": resumoPagamentos(desde(7)),
      "30": resumoPagamentos(linhas),
    },
    recentes: linhas.slice(0, 40),
  };
}
function mediaMinutos(linhas: any[], de: string, ate: string) {
  const valores = linhas.filter((linha) => linha[de] && linha[ate]).map((linha) => Math.max(0, (new Date(linha[ate]).getTime() - new Date(linha[de]).getTime()) / 60000));
  return {
    media_minutos: valores.length ? Math.round((valores.reduce((soma, valor) => soma + valor, 0) / valores.length) * 10) / 10 : null,
    quantidade: valores.length,
  };
}
function relatoriosDono() {
  const desde = inicioDoPeriodo(30);
  const pedidos = db.prepare("SELECT p.id,p.total_centavos,p.feito_em,p.preparo_em,p.finalizado_em,p.entregue_em,g.nome AS garcom_nome,e.nome AS entregue_por_nome FROM pedidos p JOIN usuarios g ON g.id=p.garcom_id LEFT JOIN usuarios e ON e.id=p.entregue_por WHERE p.feito_em>=?").all(desde) as any[];
  const porGarcom = new Map<string, { nome: string; pedidos: number; entregas: number; total_centavos: number }>();
  for (const pedido of pedidos) {
    const lancou = porGarcom.get(pedido.garcom_nome) || { nome: pedido.garcom_nome, pedidos: 0, entregas: 0, total_centavos: 0 };
    lancou.pedidos += 1;
    lancou.total_centavos += pedido.total_centavos;
    porGarcom.set(pedido.garcom_nome, lancou);
    if (pedido.entregue_por_nome) {
      const entregou = porGarcom.get(pedido.entregue_por_nome) || { nome: pedido.entregue_por_nome, pedidos: 0, entregas: 0, total_centavos: 0 };
      entregou.entregas += 1;
      porGarcom.set(pedido.entregue_por_nome, entregou);
    }
  }
  const itens = db.prepare("SELECT pi.nome AS nome,SUM(pi.quantidade) AS quantidade,SUM(pi.quantidade*pi.preco_centavos) AS total_centavos FROM pedido_itens pi JOIN pedidos p ON p.id=pi.pedido_id WHERE p.feito_em>=? GROUP BY pi.nome ORDER BY quantidade DESC,total_centavos DESC LIMIT 10").all(desde) as any[];
  return {
    pedidos_30d: pedidos.length,
    tempos: {
      espera_preparo: mediaMinutos(pedidos, "feito_em", "preparo_em"),
      preparo: mediaMinutos(pedidos, "preparo_em", "finalizado_em"),
      entrega: mediaMinutos(pedidos, "finalizado_em", "entregue_em"),
      total: mediaMinutos(pedidos, "feito_em", "entregue_em"),
    },
    por_garcom: [...porGarcom.values()].sort((a, b) => b.pedidos - a.pedidos),
    itens_mais_vendidos: itens,
  };
}
