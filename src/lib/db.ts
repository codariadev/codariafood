import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual, createHmac } from "node:crypto";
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
`);
const colunasMesas = new Set((db.prepare("PRAGMA table_info(mesas)").all() as { name: string }[]).map((c) => c.name));
for (const [coluna, tipo] of [["checkout_por", "INTEGER REFERENCES usuarios(id)"], ["checkout_em", "TEXT"], ["checkout_total_centavos", "INTEGER"], ["checkout_confirmado_por", "INTEGER REFERENCES usuarios(id)"], ["checkout_confirmado_em", "TEXT"], ["liberada_por", "INTEGER REFERENCES usuarios(id)"], ["liberada_em", "TEXT"]] as const) {
  if (!colunasMesas.has(coluna)) db.exec(`ALTER TABLE mesas ADD COLUMN ${coluna} ${tipo}`);
}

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
  const pedidosVisiveis = usuario.papel === "garcom" ? pedidos.filter((p) => mesas.some((m) => m.numero === p.mesa_numero && m.aberta_por === usuario.id) || p.garcom_id === usuario.id) : pedidos;
  return { usuario, areas, mesas, categorias, itens, config, usuarios, pedidos: pedidosVisiveis };
}
