import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync, timingSafeEqual, createHmac, createHash } from "node:crypto";
import { mkdirSync, unlinkSync, existsSync, renameSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type Papel = "dono" | "recepcionista" | "cozinha" | "garcom";
export type Usuario = { id: number; nome: string; papel: Papel; ativo: number; metodo?: string };

const dir = process.env.CODARIAFOOD_DATA_DIR || (process.env.VERCEL ? "/tmp/codariafood-data" : path.join(process.cwd(), "data"));
mkdirSync(dir, { recursive: true });
const restauracaoPendente = path.join(dir, "restauracao-pendente.db");
if (existsSync(restauracaoPendente)) {
  const atual = path.join(dir, "codariafood.db");
  if (existsSync(atual)) renameSync(atual, path.join(dir, `antes-da-restauracao-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.db`));
  for (const sufixo of ["-wal", "-shm"]) { try { unlinkSync(atual + sufixo); } catch { } }
  renameSync(restauracaoPendente, atual);
}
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
CREATE TABLE IF NOT EXISTS turnos_caixa (id INTEGER PRIMARY KEY, aberto_por INTEGER REFERENCES usuarios(id), aberto_em TEXT NOT NULL, fundo_centavos INTEGER NOT NULL DEFAULT 0, fechado_por INTEGER REFERENCES usuarios(id), fechado_em TEXT, dinheiro_informado_centavos INTEGER, dinheiro_esperado_centavos INTEGER, diferenca_centavos INTEGER);
CREATE TABLE IF NOT EXISTS movimentacoes_caixa (id INTEGER PRIMARY KEY, turno_id INTEGER NOT NULL REFERENCES turnos_caixa(id), tipo TEXT NOT NULL, valor_centavos INTEGER NOT NULL, motivo TEXT NOT NULL DEFAULT '', usuario_id INTEGER REFERENCES usuarios(id), criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pagamentos_formas (id INTEGER PRIMARY KEY, pagamento_id INTEGER NOT NULL REFERENCES pagamentos(id), forma TEXT NOT NULL, valor_centavos INTEGER NOT NULL, recebido_centavos INTEGER);
CREATE TABLE IF NOT EXISTS repasses_pagos (id INTEGER PRIMARY KEY, garcom_id INTEGER NOT NULL REFERENCES usuarios(id), periodo TEXT NOT NULL, inicio TEXT NOT NULL, fim TEXT NOT NULL, valor_centavos INTEGER NOT NULL, pago_por INTEGER REFERENCES usuarios(id), pago_em TEXT NOT NULL, UNIQUE(garcom_id,periodo,inicio));
CREATE TABLE IF NOT EXISTS despesas (id INTEGER PRIMARY KEY, descricao TEXT NOT NULL, valor_centavos INTEGER NOT NULL, vencimento TEXT NOT NULL, paga INTEGER NOT NULL DEFAULT 0, paga_em TEXT, criado_por INTEGER REFERENCES usuarios(id), criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS pedidos_conflito (id INTEGER PRIMARY KEY, cliente_uuid TEXT NOT NULL UNIQUE, mesa_numero INTEGER NOT NULL, garcom_id INTEGER REFERENCES usuarios(id), garcom_nome TEXT NOT NULL DEFAULT '', itens TEXT NOT NULL DEFAULT '[]', feito_em TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'pendente', decidido_por INTEGER REFERENCES usuarios(id), decidido_em TEXT, pedido_id INTEGER REFERENCES pedidos(id), criado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tablets_mesa (mesa_numero INTEGER PRIMARY KEY, token_hash TEXT NOT NULL, vinculado_por INTEGER REFERENCES usuarios(id), vinculado_em TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sincronia_fila (id INTEGER PRIMARY KEY, chave TEXT NOT NULL UNIQUE, tipo TEXT NOT NULL, conteudo TEXT NOT NULL, criado_em TEXT NOT NULL, tentativas INTEGER NOT NULL DEFAULT 0, ultimo_erro TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sincronia_registro (id INTEGER PRIMARY KEY, chave TEXT NOT NULL UNIQUE, tipo TEXT NOT NULL, enviado_em TEXT NOT NULL, detalhe TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sincronia_espelho_estado (tabela TEXT NOT NULL, id_local INTEGER NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(tabela,id_local));
`);
function adicionarColuna(tabela: string, coluna: string, tipo: string) {
  const colunas = new Set((db.prepare(`PRAGMA table_info(${tabela})`).all() as { name: string }[]).map((c) => c.name));
  if (colunas.has(coluna)) return;
  try { db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${tipo}`); } catch (e) { if (!String(e).includes("duplicate column")) throw e; }
}
const colunasMesas = new Set((db.prepare("PRAGMA table_info(mesas)").all() as { name: string }[]).map((c) => c.name));
for (const [coluna, tipo] of [["checkout_por", "INTEGER REFERENCES usuarios(id)"], ["checkout_em", "TEXT"], ["checkout_total_centavos", "INTEGER"], ["checkout_confirmado_por", "INTEGER REFERENCES usuarios(id)"], ["checkout_confirmado_em", "TEXT"], ["liberada_por", "INTEGER REFERENCES usuarios(id)"], ["liberada_em", "TEXT"], ["comanda_id", "INTEGER REFERENCES comandas(id)"]] as const) {
  adicionarColuna("mesas", coluna, tipo);
}
const colunasPedidos = new Set((db.prepare("PRAGMA table_info(pedidos)").all() as { name: string }[]).map((c) => c.name));
adicionarColuna("pedidos", "cliente_uuid", "TEXT");
adicionarColuna("pedidos", "origem", "TEXT NOT NULL DEFAULT ''");
adicionarColuna("mesas", "aguardando_pagamento_pdv", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("mesas", "chamado_garcom_em", "TEXT");
adicionarColuna("mesas", "checkout_formas_json", "TEXT NOT NULL DEFAULT '[]'");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS pedidos_cliente_uuid ON pedidos(cliente_uuid) WHERE cliente_uuid IS NOT NULL");
const colunasPagamentos = new Set((db.prepare("PRAGMA table_info(pagamentos)").all() as { name: string }[]).map((c) => c.name));
adicionarColuna("pagamentos", "turno_id", "INTEGER REFERENCES turnos_caixa(id)");
const colunasItens = new Set((db.prepare("PRAGMA table_info(itens)").all() as { name: string }[]).map((c) => c.name));
adicionarColuna("itens", "estoque_quantidade", "INTEGER");
adicionarColuna("itens", "estoque_minimo", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("itens", "vai_cozinha", "INTEGER NOT NULL DEFAULT 1");
adicionarColuna("pedido_itens", "vai_cozinha", "INTEGER NOT NULL DEFAULT 1");
const colunasMesasTipo = new Set((db.prepare("PRAGMA table_info(mesas)").all() as { name: string }[]).map((c) => c.name));
adicionarColuna("areas", "ativa", "INTEGER NOT NULL DEFAULT 1");
adicionarColuna("mesas", "tipo", "TEXT NOT NULL DEFAULT 'mesa'");
adicionarColuna("mesas", "cliente_nome", "TEXT NOT NULL DEFAULT ''");
adicionarColuna("usuarios", "login", "TEXT");
adicionarColuna("usuarios", "senha_hash", "TEXT");
adicionarColuna("usuarios", "origem_crm", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("usuarios", "login_falhas", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("usuarios", "ponto_fixo", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("usuarios", "login_bloqueado_ate", "TEXT");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS usuarios_login ON usuarios(lower(login)) WHERE login IS NOT NULL AND login<>''");
adicionarColuna("mesas", "cliente_telefone", "TEXT NOT NULL DEFAULT ''");
adicionarColuna("mesas", "cliente_endereco", "TEXT NOT NULL DEFAULT ''");
adicionarColuna("mesas", "entrega_estado", "TEXT NOT NULL DEFAULT ''");
adicionarColuna("mesas", "taxa_entrega_centavos", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("pagamentos", "taxa_entrega_centavos", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("turnos_caixa", "couvert_centavos", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("mesas", "couvert_pessoas", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("mesas", "couvert_valor_centavos", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("pagamentos", "couvert_centavos", "INTEGER NOT NULL DEFAULT 0");
adicionarColuna("usuarios", "pin_padrao", "INTEGER");
adicionarColuna("usuarios", "sessao_versao", "INTEGER NOT NULL DEFAULT 0");
db.exec(`
CREATE TABLE IF NOT EXISTS sessoes_revogadas (jti TEXT PRIMARY KEY, expira_em INTEGER NOT NULL, revogado_em TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS pedidos_mesa_feito ON pedidos(mesa_numero, feito_em);
CREATE INDEX IF NOT EXISTS pedidos_estado_entregue ON pedidos(estado, entregue_em);
CREATE INDEX IF NOT EXISTS pedido_itens_pedido ON pedido_itens(pedido_id);
CREATE INDEX IF NOT EXISTS pagamentos_criado ON pagamentos(criado_em);
CREATE INDEX IF NOT EXISTS pagamentos_turno ON pagamentos(turno_id);
CREATE INDEX IF NOT EXISTS pagamentos_comanda ON pagamentos(comanda_id);
CREATE INDEX IF NOT EXISTS pagamentos_formas_pagamento ON pagamentos_formas(pagamento_id);
CREATE INDEX IF NOT EXISTS comandas_mesa_aberta ON comandas(mesa_numero, aberta_em);
CREATE INDEX IF NOT EXISTS mesas_estado ON mesas(estado);
`);

export function hashPin(pin: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pin, salt, 64).toString("hex")}`;
}
export function conferirPin(pin: string, guardado: string) {
  try {
    const [salt, hash] = String(guardado || "").split(":");
    if (!salt || !hash || !/^[a-f0-9]+$/i.test(hash)) return false;
    const esperado = Buffer.from(hash, "hex");
    if (esperado.length !== 64) return false;
    return timingSafeEqual(scryptSync(pin, salt, 64), esperado);
  } catch { return false; }
}
export const hashSenha = hashPin;
export function conferirSenha(senha: string, guardado: string | null | undefined) {
  if (!guardado) return false;
  return conferirPin(senha, guardado);
}
export function configValor(chave: string, padrao = "") {
  const linha = db.prepare("SELECT valor FROM configuracoes WHERE chave=?").get(chave) as { valor: string } | undefined;
  return linha?.valor ?? padrao;
}
const agora = () => new Date().toISOString();
export function registrar(tipo: string, usuarioId: number | null, detalhe: string) {
  db.prepare("INSERT INTO eventos(tipo,usuario_id,detalhe,criado_em) VALUES(?,?,?,?)").run(tipo, usuarioId, detalhe, agora());
}
export const modoDemo = () => process.env.CODARIAFOOD_DEMO === "1";
function semear() {
  db.exec("BEGIN IMMEDIATE");
  try {
  const total = db.prepare("SELECT COUNT(*) AS n FROM usuarios").get() as { n: number };
  if (total.n > 0) { db.exec("COMMIT"); return; }
  const demo = modoDemo();
  const usuarios: [string, Papel, string][] = (demo
    ? [
        ["Dono", "dono", "1000"],
        ["Recepção", "recepcionista", "2000"],
        ["Cozinha", "cozinha", "3000"],
        ["Garçom 1", "garcom", "4001"],
        ["Garçom 2", "garcom", "4002"],
      ] as [string, Papel, string][]
    : [["Dono", "dono", randomBytes(24).toString("hex")]] as [string, Papel, string][]);
  for (const [nome, papel, pin] of usuarios) {
    db.prepare("INSERT INTO usuarios(nome,papel,pin_hash,criado_em,pin_padrao) VALUES(?,?,?,?,?)").run(nome, papel, hashPin(pin), agora(), demo ? 1 : 0);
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
  if (demo) categorias.forEach(([nome, itens], ordem) => {
    const r = db.prepare("INSERT INTO categorias(nome,ordem) VALUES(?,?)").run(nome, ordem);
    for (const [item, preco, opcionais, retiradas] of itens) {
      db.prepare("INSERT INTO itens(categoria_id,nome,preco_centavos,opcionais,retiradas,vai_cozinha) VALUES(?,?,?,?,?,?)").run(r.lastInsertRowid, item, preco, opcionais, retiradas, nome === "Bebidas" ? 0 : 1);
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
    som_cozinha_novo: "sim",
    som_cozinha_intensidade: "forte_repetindo",
    som_pronto_garcom: "sim",
    som_pronto_pdv: "sim",
    impressora_pedidos: "nao",
    impressora_fechamento: "sim",
    fechamento_garcom: "nao",
    nome_estabelecimento: "CodariaFood",
    bloqueio_estoque: "nao",
    controla_estoque: "nao",
    login_todos: "nao",
    acesso_garcom: "texto_senha",
    taxa_entrega_centavos: "0",
    primeiro_uso_concluido: "nao",
    backup_automatico: "sim",
    backup_pasta: "",
    backup_retencao_dias: "14",
    url_apk_garcom: process.env.CODARIAFOOD_APK_URL || "",
    sincronia_ativa: "nao",
    sincronia_endereco: "",
    sincronia_chave: "",
    pagamentos_endereco: "",
    pagamentos_chave: "",
  };
  for (const [chave, valor] of Object.entries(config)) db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?)").run(chave, valor);
  registrar("sistema_iniciado", null, demo ? "Base de demonstração criada com usuários, mesas e cardápio de exemplo" : "Base criada zerada: mesas livres, sem cardápio, equipe ou pedidos de exemplo");
  db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
}
semear();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('bloqueio_estoque','nao')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('controla_estoque','nao')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('login_todos','nao')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('acesso_garcom','texto_senha')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('taxa_entrega_centavos','0')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('som_cozinha_novo','sim')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('som_cozinha_intensidade','forte_repetindo')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('som_pronto_garcom','sim')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('som_pronto_pdv','sim')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('backup_automatico','sim')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('backup_pasta','')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('backup_retencao_dias','14')").run();
db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES('url_apk_garcom',?)").run(process.env.CODARIAFOOD_APK_URL || "");
for (const chave of ["sincronia_ativa", "sincronia_endereco", "sincronia_chave", "pagamentos_endereco", "pagamentos_chave"]) db.prepare("INSERT OR IGNORE INTO configuracoes(chave,valor) VALUES(?,'')").run(chave);
if (!configValor("sincronia_ativa")) db.prepare("UPDATE configuracoes SET valor='nao' WHERE chave='sincronia_ativa'").run();
if (!db.prepare("SELECT valor FROM configuracoes WHERE chave='primeiro_uso_concluido'").get()) {
  const nomeCasa = configValor("nome_estabelecimento", "CodariaFood");
  const donoComSenha = db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE papel='dono' AND senha_hash IS NOT NULL AND senha_hash<>''").get() as { n: number };
  const jaConfigurado = nomeCasa !== "CodariaFood" || donoComSenha.n > 0;
  db.prepare("INSERT INTO configuracoes(chave,valor) VALUES('primeiro_uso_concluido',?)").run(jaConfigurado ? "sim" : "nao");
}
function garantirBalcao() {
  const existe = db.prepare("SELECT COUNT(*) AS n FROM mesas WHERE tipo='balcao'").get() as { n: number };
  if (existe.n > 0) return;
  let area = db.prepare("SELECT id FROM areas WHERE nome='Balcão / retirada'").get() as { id: number } | undefined;
  if (!area) {
    const r = db.prepare("INSERT INTO areas(nome,numero_inicial,quantidade) VALUES('Balcão / retirada',901,10)").run();
    area = { id: Number(r.lastInsertRowid) };
  }
  for (let i = 0; i < 10; i++) db.prepare("INSERT OR IGNORE INTO mesas(area_id,numero,tipo) VALUES(?,?,'balcao')").run(area.id, 901 + i);
  db.prepare("UPDATE mesas SET tipo='balcao',area_id=? WHERE numero BETWEEN 901 AND 910").run(area.id);
}
garantirBalcao();
function garantirEntrega() {
  const existe = db.prepare("SELECT COUNT(*) AS n FROM mesas WHERE tipo='entrega'").get() as { n: number };
  if (existe.n > 0) return;
  let area = db.prepare("SELECT id FROM areas WHERE nome='Entrega'").get() as { id: number } | undefined;
  if (!area) {
    const r = db.prepare("INSERT INTO areas(nome,numero_inicial,quantidade) VALUES('Entrega',951,10)").run();
    area = { id: Number(r.lastInsertRowid) };
  }
  for (let i = 0; i < 10; i++) db.prepare("INSERT OR IGNORE INTO mesas(area_id,numero,tipo) VALUES(?,?,'entrega')").run(area.id, 951 + i);
  db.prepare("UPDATE mesas SET tipo='entrega',area_id=? WHERE numero BETWEEN 951 AND 960").run(area.id);
}
garantirEntrega();
export const caminhoBanco = path.join(dir, "codariafood.db");
export function pastaBackups() {
  const configurada = configValor("backup_pasta", "").trim();
  const pasta = configurada ? (path.isAbsolute(configurada) ? configurada : path.join(process.cwd(), configurada)) : path.join(dir, "backups");
  mkdirSync(pasta, { recursive: true });
  return pasta;
}
export function fazerBackup(manual = false) {
  const pasta = pastaBackups();
  const hoje = new Date();
  const carimbo = manual
    ? hoje.toISOString().replace(/[:.]/g, "-").slice(0, 19)
    : hoje.toISOString().slice(0, 10);
  const destino = path.join(pasta, `codariafood-${carimbo}.db`);
  if (!manual && existsSync(destino)) return destino;
  db.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
  // Regra do Lucas: backup antigo nunca e apagado automaticamente.
  registrar("backup_gerado", null, `Backup ${manual ? "manual" : "automático"} em ${destino}`);
  return destino;
}
function agendarBackupAutomatico() {
  const verificar = () => {
    try { if (configValor("backup_automatico", "sim") === "sim") fazerBackup(false); } catch { }
  };
  verificar();
  const intervalo = setInterval(verificar, 60 * 60 * 1000);
  if (typeof intervalo.unref === "function") intervalo.unref();
}
agendarBackupAutomatico();

export const pinsDeFabrica = ["1000", "2000", "3000", "4001", "4002"];
function marcaPinPadrao(usuario: { id: number; pin_hash: string; pin_padrao: number | null }) {
  if (usuario.pin_padrao !== null && usuario.pin_padrao !== undefined) return usuario.pin_padrao === 1;
  const padrao = pinsDeFabrica.some((pin) => conferirPin(pin, usuario.pin_hash)) ? 1 : 0;
  db.prepare("UPDATE usuarios SET pin_padrao=? WHERE id=?").run(padrao, usuario.id);
  return padrao === 1;
}
export function pinsPadraoAtivos() {
  const usuarios = db.prepare("SELECT id,nome,papel,pin_hash,pin_padrao FROM usuarios WHERE ativo=1 ORDER BY papel,nome").all() as any[];
  return usuarios.filter((u) => marcaPinPadrao(u)).map((u) => ({ id: u.id, nome: u.nome, papel: u.papel }));
}
export function donoUsaPinPadrao() {
  const donos = db.prepare("SELECT id,pin_hash,pin_padrao,senha_hash FROM usuarios WHERE ativo=1 AND papel='dono'").all() as any[];
  if (donos.some((u) => u.senha_hash)) return false;
  return donos.some((u) => marcaPinPadrao(u));
}

// Segredo da sessao mora na pasta data (fora da troca da atualizacao) e e
// lido daqui, nao so do ambiente: subir pelo atalho, pelo servico ou direto
// pelo server.js usa a MESMA chave. Antes, lancador diferente = segredo
// diferente = todo mundo deslogado no F5/reabertura.
function segredoDaSessao() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const arquivo = path.join(dir, ".chave-sessao");
  try {
    const guardado = readFileSync(arquivo, "utf8").trim();
    if (guardado) return guardado;
  } catch { }
  const novo = randomBytes(32).toString("hex");
  try {
    writeFileSync(arquivo, novo, { mode: 0o600, flag: "wx" });
    return novo;
  } catch {
    try {
      const guardado = readFileSync(arquivo, "utf8").trim();
      if (guardado) return guardado;
    } catch { }
    return novo;
  }
}
const segredo = segredoDaSessao();
function duracaoSessaoTeste(variavel: string, padrao: number) {
  if (process.env.CODARIAFOOD_ROTAS_TESTE !== "1") return padrao;
  const valor = Number(process.env[variavel]);
  return Number.isFinite(valor) && valor >= 1000 ? valor : padrao;
}
export const DURACAO_SESSAO_MS = duracaoSessaoTeste("CODARIAFOOD_SESSAO_MS", 12 * 60 * 60 * 1000);
export const DURACAO_SESSAO_GARCOM_MS = duracaoSessaoTeste("CODARIAFOOD_SESSAO_GARCOM_MS", 30 * 24 * 60 * 60 * 1000);
function assinarSessao(dados: Record<string, unknown>) {
  const corpo = Buffer.from(JSON.stringify(dados)).toString("base64url");
  return `${corpo}.${createHmac("sha256", segredo).update(corpo).digest("base64url")}`;
}
function versaoSessaoUsuario(id: number) {
  const linha = db.prepare("SELECT sessao_versao FROM usuarios WHERE id=?").get(id) as { sessao_versao: number } | undefined;
  return linha?.sessao_versao ?? 0;
}
export function derrubarSessoesDoUsuario(id: number) {
  db.prepare("UPDATE usuarios SET sessao_versao=sessao_versao+1 WHERE id=?").run(id);
}
export function criarSessao(usuario: Usuario, metodo = "pin") {
  const duracao = usuario.papel === "garcom" ? DURACAO_SESSAO_GARCOM_MS : DURACAO_SESSAO_MS;
  return assinarSessao({ id: usuario.id, metodo, jti: randomBytes(16).toString("hex"), sv: versaoSessaoUsuario(usuario.id), exp: Date.now() + duracao });
}
export function criarSessaoPainelGarcom() {
  return assinarSessao({ id: 0, metodo: "ponto_fixo", jti: randomBytes(16).toString("hex"), sv: Number(configValor("sessao_versao_painel", "0")) || 0, exp: Date.now() + DURACAO_SESSAO_MS });
}
export function criarSessaoCozinhaDerivada(origem: Usuario) {
  const cozinha = db.prepare("SELECT id,nome,papel,ativo FROM usuarios WHERE ativo=1 AND papel='cozinha' ORDER BY id LIMIT 1").get() as Usuario | undefined;
  if (!cozinha) return null;
  return assinarSessao({ id: cozinha.id, metodo: "cozinha_derivada", origem_id: origem.id, jti: randomBytes(16).toString("hex"), sv: versaoSessaoUsuario(cozinha.id), exp: Date.now() + DURACAO_SESSAO_MS });
}
function dadosSessaoValida(token: string | undefined) {
  if (!token) return null;
  const [corpo, assinatura] = token.split(".");
  if (!corpo || !assinatura) return null;
  const esperada = createHmac("sha256", segredo).update(corpo).digest("base64url");
  if (assinatura.length !== esperada.length || !timingSafeEqual(Buffer.from(assinatura), Buffer.from(esperada))) return null;
  try { return JSON.parse(Buffer.from(corpo, "base64url").toString()); } catch { return null; }
}
function chaveRevogacao(token: string, dados: any) {
  return dados?.jti ? `jti:${String(dados.jti)}` : `token:${createHash("sha256").update(token).digest("hex")}`;
}
export function revogarSessao(token: string | undefined) {
  const dados = dadosSessaoValida(token);
  if (!token || !dados) return;
  db.prepare("INSERT OR IGNORE INTO sessoes_revogadas(jti,expira_em,revogado_em) VALUES(?,?,?)")
    .run(chaveRevogacao(token, dados), Number(dados.exp) || Date.now(), new Date().toISOString());
}
export function garcomPorPin(pin: string): Usuario | null {
  if (!/^\d{4,8}$/.test(pin)) return null;
  const garcons = db.prepare("SELECT id,nome,papel,ativo,pin_hash FROM usuarios WHERE ativo=1 AND papel='garcom'").all() as any[];
  const garcom = garcons.find((u) => conferirPin(pin, u.pin_hash));
  return garcom ? { id: garcom.id, nome: garcom.nome, papel: garcom.papel, ativo: garcom.ativo, metodo: "ponto_fixo" } : null;
}
export function usuarioDaSessao(cookie: string | undefined): Usuario | null {
  const dados = dadosSessaoValida(cookie);
  if (!cookie || !dados) return null;
  if (Number(dados.exp) < Date.now()) return null;
  if (db.prepare("SELECT jti FROM sessoes_revogadas WHERE jti=?").get(chaveRevogacao(cookie, dados))) return null;
  if (dados.metodo === "cozinha_derivada") {
    const origem = db.prepare("SELECT id FROM usuarios WHERE id=? AND ativo=1 AND papel IN ('dono','recepcionista')").get(dados.origem_id);
    if (!origem) return null;
    const cozinha = db.prepare("SELECT id,nome,papel,ativo,sessao_versao FROM usuarios WHERE id=? AND ativo=1 AND papel='cozinha'").get(dados.id) as any;
    if (!cozinha || (dados.sv ?? 0) !== cozinha.sessao_versao) return null;
    return { id: cozinha.id, nome: cozinha.nome, papel: cozinha.papel, ativo: cozinha.ativo, metodo: "cozinha_derivada" };
  }
  if (dados.metodo === "ponto_fixo" && dados.id === 0) {
    if (configValor("acesso_garcom", "texto_senha") !== "pin_fixo") return null;
    if ((dados.sv ?? 0) !== (Number(configValor("sessao_versao_painel", "0")) || 0)) return null;
    return { id: 0, nome: "Ponto fixo", papel: "garcom", ativo: 1, metodo: "ponto_fixo" };
  }
  const usuario = db.prepare("SELECT id,nome,papel,ativo,sessao_versao FROM usuarios WHERE id=? AND ativo=1").get(dados.id) as any;
  if (!usuario || (dados.sv ?? 0) !== usuario.sessao_versao) return null;
  return { id: usuario.id, nome: usuario.nome, papel: usuario.papel, ativo: usuario.ativo, metodo: dados.metodo || "pin" };
}
export function renovarSessaoSePreciso(token: string | undefined): string | null {
  const usuario = usuarioDaSessao(token);
  const dados = dadosSessaoValida(token);
  if (!token || !usuario || !dados) return null;
  if (dados.metodo === "cozinha_derivada") return null;
  const duracao = usuario.papel === "garcom" && dados.metodo !== "ponto_fixo" ? DURACAO_SESSAO_GARCOM_MS : DURACAO_SESSAO_MS;
  if (Number(dados.exp || 0) - Date.now() > duracao / 2) return null;
  return assinarSessao({ ...dados, jti: randomBytes(16).toString("hex"), exp: Date.now() + duracao });
}
export function tokenDaRequisicao(req: { headers: Headers; cookies: { get(nome: string): { value: string } | undefined }; nextUrl?: URL }) {
  const autorizacao = req.headers.get("authorization") || "";
  return autorizacao.startsWith("Bearer ") ? autorizacao.slice(7) : req.nextUrl?.searchParams.get("token") || req.cookies.get("codariafood_sessao")?.value;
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
  const usuario = usuarioDaSessao(tokenDaRequisicao(req));
  if (!usuario) return null;
  if (rota === "cozinha-monitor") {
    if (usuario.papel !== "cozinha") return null;
  } else if (rota && rota !== "geral") {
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
function validadeComandaIso(deIso: string) {
  const segundos = Number(process.env.CODARIAFOOD_COMANDA_VALIDADE_SEGUNDOS || 86400);
  const base = new Date(deIso).getTime();
  return new Date((Number.isFinite(base) ? base : Date.now()) + (Number.isFinite(segundos) && segundos > 0 ? segundos : 86400) * 1000).toISOString();
}
export function criarComanda(mesaNumero: number, usuarioId: number | null, abertaEm: string) {
  const r = db.prepare("INSERT INTO comandas(mesa_numero,aberta_por,aberta_em,expira_em) VALUES(?,?,?,?)").run(mesaNumero, usuarioId, abertaEm, validadeComandaIso(abertaEm));
  const id = Number(r.lastInsertRowid);
  const token = tokenDaComanda({ id, versao: 1 });
  db.prepare("UPDATE comandas SET token_hash=? WHERE id=?").run(hashToken(token), id);
  db.prepare("UPDATE mesas SET comanda_id=? WHERE numero=?").run(id, mesaNumero);
  return token;
}
export function regenerarComanda(comandaId: number) {
  db.prepare("UPDATE comandas SET versao=versao+1,expira_em=CASE WHEN checkout_em IS NULL THEN ? ELSE expira_em END WHERE id=?").run(validadeComandaIso(new Date().toISOString()), comandaId);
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
export function nomeEstabelecimento() {
  const linha = db.prepare("SELECT valor FROM configuracoes WHERE chave='nome_estabelecimento'").get() as { valor: string } | undefined;
  return linha?.valor?.trim() || "CodariaFood";
}
export function dadosComandaPublica(comanda: Comanda) {
  const mesa = db.prepare("SELECT m.numero,m.estado,m.tipo,m.cliente_nome,a.nome AS area FROM mesas m JOIN areas a ON a.id=m.area_id WHERE m.numero=?").get(comanda.mesa_numero) as any;
  const pedidosBrutos = db.prepare("SELECT id,estado,total_centavos,feito_em,preparo_em,finalizado_em,entregue_em FROM pedidos WHERE mesa_numero=? AND feito_em>=? ORDER BY id").all(comanda.mesa_numero, comanda.aberta_em) as any[];
  const itens = db.prepare("SELECT pi.pedido_id,pi.nome,pi.preco_centavos,pi.quantidade,pi.opcionais,pi.retiradas,pi.observacao FROM pedido_itens pi JOIN pedidos p ON p.id=pi.pedido_id WHERE p.mesa_numero=? AND p.feito_em>=? ORDER BY pi.id").all(comanda.mesa_numero, comanda.aberta_em) as any[];
  const pedidos = pedidosBrutos.map((p) => ({ ...p, itens: itens.filter((i) => i.pedido_id === p.id) }));
  return {
    estabelecimento: nomeEstabelecimento(),
    mesa_numero: comanda.mesa_numero,
    tipo: mesa?.tipo || "mesa",
    cliente_nome: mesa?.cliente_nome || "",
    area: mesa?.area || "",
    estado_mesa: mesa?.estado || "",
    aberta_em: comanda.aberta_em,
    checkout_em: comanda.checkout_em,
    expira_em: comanda.expira_em,
    total_centavos: pedidos.reduce((soma, p) => soma + p.total_centavos, 0),
    pedidos,
  };
}
const acessosPublicos = new Map<string, { inicio: number; total: number; janelaMs: number }>();
export function dentroDoLimitePublico(chave: string, maximo: number, janelaMs = 60000) {
  const agoraMs = Date.now();
  if (acessosPublicos.size > 500) {
    for (const [nome, acesso] of acessosPublicos) if (agoraMs - acesso.inicio >= acesso.janelaMs) acessosPublicos.delete(nome);
  }
  const atual = acessosPublicos.get(chave);
  if (!atual || agoraMs - atual.inicio >= janelaMs) {
    acessosPublicos.set(chave, { inicio: agoraMs, total: 1, janelaMs });
    return true;
  }
  atual.total += 1;
  return atual.total <= maximo;
}
export function origemRequisicao(req: { headers: Headers }) {
  if (process.env.CODARIAFOOD_PROXY_CONFIAVEL === "1") {
    const encaminhado = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (encaminhado) return encaminhado.slice(0, 64);
  }
  return "local";
}
export function estado(usuario: Usuario) {
  const configBruta = Object.fromEntries((db.prepare("SELECT chave,valor FROM configuracoes").all() as { chave: string; valor: string }[]).map((r) => [r.chave, r.valor]));
  if (configBruta.sincronia_vinculo_automatico === "sim" && configBruta.sincronia_chave && (!configBruta.pagamentos_chave || !configBruta.pagamentos_endereco)) {
    const gravar = db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor");
    if (!configBruta.pagamentos_endereco && configBruta.sincronia_endereco) { gravar.run("pagamentos_endereco", configBruta.sincronia_endereco); configBruta.pagamentos_endereco = configBruta.sincronia_endereco; }
    if (!configBruta.pagamentos_chave) { gravar.run("pagamentos_chave", configBruta.sincronia_chave); configBruta.pagamentos_chave = configBruta.sincronia_chave; }
    registrar("vinculo_automatico_crm", null, "Chave do caixa do vínculo automático também aplicada à cobrança da Codaria");
  }
  const config: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(configBruta)) {
    if (chave.startsWith("sincronia_") && chave !== "sincronia_ativa" && chave !== "sincronia_endereco") continue;
    if (chave.startsWith("pagamentos_") && chave !== "pagamentos_endereco") continue;
    if (chave.startsWith("assinatura_")) continue;
    if (chave.startsWith("logs_")) continue;
    if (chave === "senha_mestre_hash" || chave === "sessao_versao_painel") continue;
    config[chave] = valor;
  }
  config.sincronia_ativa = configBruta.sincronia_ativa || "nao";
  config.sincronia_endereco = process.env.CODARIAFOOD_SINCRONIA_URL || configBruta.sincronia_endereco || "";
  config.senha_mestre_definida = configBruta.senha_mestre_hash ? "sim" : "nao";
  config.sincronia_tem_chave = process.env.CODARIAFOOD_SINCRONIA_CHAVE || configBruta.sincronia_chave ? "sim" : "nao";
  config.pagamentos_endereco = process.env.CODARIA_PAGAMENTOS_URL || configBruta.pagamentos_endereco || "";
  config.pagamentos_tem_chave = process.env.CODARIA_PAGAMENTOS_CHAVE || configBruta.pagamentos_chave ? "sim" : "nao";
  config.pagamentos_configurada = config.pagamentos_endereco && config.pagamentos_tem_chave === "sim" ? "sim" : "nao";
  const pedidosBrutos = db.prepare(`SELECT p.*, g.nome AS garcom_nome, pp.nome AS preparo_por_nome, fp.nome AS finalizado_por_nome, ep.nome AS entregue_por_nome FROM pedidos p JOIN usuarios g ON g.id=p.garcom_id LEFT JOIN usuarios pp ON pp.id=p.preparo_por LEFT JOIN usuarios fp ON fp.id=p.finalizado_por LEFT JOIN usuarios ep ON ep.id=p.entregue_por WHERE p.estado<>'entregue' OR p.entregue_em >= datetime('now','-1 day') ORDER BY p.id`).all() as any[];
  const itensPedido = pedidosBrutos.length
    ? db.prepare(`SELECT * FROM pedido_itens WHERE pedido_id IN (${pedidosBrutos.map(() => "?").join(",")}) ORDER BY id`).all(...pedidosBrutos.map((p) => p.id)) as any[]
    : [];
  const pedidos = pedidosBrutos.map((p) => ({ ...p, itens: itensPedido.filter((i) => i.pedido_id === p.id) }));
  if (usuario.papel === "cozinha") {
    const daCozinha = pedidos.filter((p) => (p.estado === "feito" || p.estado === "preparo" || p.estado === "finalizado") && p.itens.some((i: any) => i.vai_cozinha !== 0)).map((p) => ({ ...p, itens: p.itens.filter((i: any) => i.vai_cozinha !== 0) }));
    return { usuario, areas: [], mesas: [], categorias: [], itens: [], config, usuarios: [], pedidos: daCozinha };
  }
  const areas = db.prepare("SELECT * FROM areas ORDER BY id").all();
  const mesas = db.prepare("SELECT m.*, a.nome AS area, a.ativa AS area_ativa, u.nome AS aberta_por_nome, cu.nome AS checkout_por_nome, ccu.nome AS checkout_confirmado_por_nome, lu.nome AS liberada_por_nome FROM mesas m JOIN areas a ON a.id=m.area_id LEFT JOIN usuarios u ON u.id=m.aberta_por LEFT JOIN usuarios cu ON cu.id=m.checkout_por LEFT JOIN usuarios ccu ON ccu.id=m.checkout_confirmado_por LEFT JOIN usuarios lu ON lu.id=m.liberada_por ORDER BY m.numero").all() as any[];
  for (const mesa of mesas) {
    const daMesa = pedidos.filter((p) => p.mesa_numero === mesa.numero && (!mesa.aberta_em || p.feito_em >= mesa.aberta_em));
    mesa.couvert_total_centavos = (mesa.couvert_pessoas || 0) * (mesa.couvert_valor_centavos || 0);
    mesa.total_centavos = mesa.checkout_total_centavos ?? daMesa.reduce((soma, p) => soma + p.total_centavos, 0) + (mesa.estado === 'livre' ? 0 : (mesa.taxa_entrega_centavos || 0) + mesa.couvert_total_centavos);
    mesa.pedidos_abertos = daMesa.filter((p) => p.estado !== "entregue").length;
    mesa.pedidos_prontos = daMesa.filter((p) => p.estado === "finalizado").length;
    try { mesa.checkout_formas = JSON.parse(mesa.checkout_formas_json || "[]"); } catch { mesa.checkout_formas = []; }
    delete mesa.checkout_formas_json;
  }
  const categorias = db.prepare("SELECT * FROM categorias ORDER BY ordem,nome").all();
  const itens = db.prepare("SELECT * FROM itens WHERE ativo=1 ORDER BY nome").all();
  const usuarios = usuario.papel === "dono" ? (db.prepare("SELECT id,nome,papel,ativo,login,senha_hash,origem_crm,ponto_fixo FROM usuarios ORDER BY papel,nome").all() as any[]).map((u) => ({ id: u.id, nome: u.nome, papel: u.papel, ativo: u.ativo, login: u.login || "", tem_senha: Boolean(u.senha_hash), origem_crm: Boolean(u.origem_crm), ponto_fixo: Boolean(u.ponto_fixo) })) : [];
  const pedidosVisiveis = usuario.papel === "garcom" ? pedidos.filter((p) => mesas.some((m) => m.numero === p.mesa_numero && m.estado !== "livre") || p.garcom_id === usuario.id) : pedidos;
  const pedidosConflito = ["dono", "recepcionista"].includes(usuario.papel)
    ? (db.prepare("SELECT * FROM pedidos_conflito WHERE estado='pendente' ORDER BY feito_em,id").all() as any[]).map((c) => ({ ...c, itens: (() => { try { return JSON.parse(c.itens); } catch { return []; } })() }))
    : [];
  const base = { usuario, areas, mesas, categorias, itens, config, usuarios, pedidos: pedidosVisiveis, pedidos_conflito: pedidosConflito };
  if (usuario.papel === "recepcionista") return { ...base, caixa: caixaAtual() };
  if (usuario.papel !== "dono") return base;
  const pendentes = (db.prepare("SELECT COUNT(*) AS n FROM sincronia_fila").get() as { n: number }).n;
  const sincronia = {
    estado: config.sincronia_ativa !== "sim" ? "desligada" : configBruta.sincronia_estado || "aguardando_internet",
    ultima: configBruta.sincronia_ultima || "",
    erro: configBruta.sincronia_erro || "",
    pendentes,
    versao_nova: configBruta.sincronia_versao_nova || "",
    restauracao_disponivel: configBruta.sincronia_restauracao_decisao === "aguardando" && Boolean(configBruta.sincronia_restauracao_de),
    restauracao_aguardando: configBruta.sincronia_restauracao_decisao === "aguardando",
    restauracao_de: configBruta.sincronia_restauracao_de || "",
    restauracao_pendente: existsSync(restauracaoPendente),
    espelho_erro: configBruta.sincronia_espelho_erro || "",
    registros: db.prepare("SELECT tipo,enviado_em,detalhe FROM sincronia_registro ORDER BY id DESC LIMIT 5").all(),
  };
  const pagamentos = {
    configurada: config.pagamentos_configurada === "sim",
    endereco: config.pagamentos_endereco,
    tem_chave: config.pagamentos_tem_chave === "sim",
    ultima_conferencia: configBruta.pagamentos_ultima_conferencia || "",
    erro: configBruta.pagamentos_erro || "",
    cobranca: configBruta.pagamentos_cobranca_referencia ? {
      referencia: configBruta.pagamentos_cobranca_referencia,
      tipo: configBruta.pagamentos_cobranca_tipo || "mensalidade",
      metodo: configBruta.pagamentos_cobranca_metodo || "ambos",
      status: configBruta.pagamentos_cobranca_status || "",
      pagavel: !["paga", "paga_externa", "baixa_externa", "assinatura_ativa", "substituida", "cancelada", "encerrada"].includes(configBruta.pagamentos_cobranca_status || ""),
      competencia: configBruta.pagamentos_cobranca_competencia || "",
      vencimento: configBruta.pagamentos_cobranca_vencimento || "",
      modo_pagamento: configBruta.pagamentos_cobranca_modo_pagamento || "",
      valor_centavos: Number(configBruta.pagamentos_cobranca_valor_centavos || 0) || 0,
      link_pagamento: ["paga", "paga_externa", "baixa_externa", "assinatura_ativa", "substituida", "cancelada", "encerrada"].includes(configBruta.pagamentos_cobranca_status || "") ? "" : configBruta.pagamentos_cobranca_link || "",
      descricao: configBruta.pagamentos_cobranca_descricao || "",
      repetida: configBruta.pagamentos_cobranca_repetida === "sim",
      atualizada_em: configBruta.pagamentos_cobranca_atualizada_em || "",
    } : null,
    cobrancas: (() => { try { const lista = JSON.parse(configBruta.pagamentos_lista_json || "[]"); return Array.isArray(lista) ? lista.slice(0, 80).map((item: any) => ({ ...item, link_pagamento: ["paga", "paga_externa", "assinatura_ativa", "substituida", "cancelada", "encerrada"].includes(item?.status || "") || item?.pagavel === false ? "" : item?.link_pagamento || "" })) : []; } catch { return []; } })(),
    lista_atualizada_em: configBruta.pagamentos_lista_atualizada_em || "",
    lista_erro: configBruta.pagamentos_lista_erro || "",
  };
  return { ...base, caixa: caixaAtual(true), financeiro: financeiroDono(), relatorios: relatoriosDono(), pins_padrao: pinsPadraoAtivos(), sincronia, pagamentos };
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
    cartao_credito: { total_centavos: 0, quantidade: 0 },
    cartao_debito: { total_centavos: 0, quantidade: 0 },
    pix: { total_centavos: 0, quantidade: 0 },
  };
  let total = 0;
  let couvert = 0;
  let subtotal = 0;
  let desconto = 0;
  let acrescimo = 0;
  for (const linha of linhas) {
    total += linha.total_centavos;
    couvert += linha.couvert_centavos || 0;
    subtotal += linha.subtotal_centavos;
    desconto += linha.desconto_centavos;
    acrescimo += linha.acrescimo_centavos;
    const formasLinha = linha.formas?.length ? linha.formas : [{ forma: linha.forma, valor_centavos: linha.total_centavos }];
    for (const parte of formasLinha) {
      if (!porForma[parte.forma]) porForma[parte.forma] = { total_centavos: 0, quantidade: 0 };
      porForma[parte.forma].total_centavos += parte.valor_centavos;
      porForma[parte.forma].quantidade += 1;
    }
  }
  return {
    total_centavos: total,
    couvert_centavos: couvert,
    subtotal_centavos: subtotal,
    desconto_centavos: desconto,
    acrescimo_centavos: acrescimo,
    checkouts: linhas.length,
    ticket_medio_centavos: linhas.length ? Math.round(total / linhas.length) : 0,
    por_forma: porForma,
  };
}
export function pagamentosComFormas(desdeIso: string) {
  const linhas = db.prepare("SELECT p.id,p.mesa_numero,p.subtotal_centavos,p.desconto_centavos,p.acrescimo_centavos,p.total_centavos,p.forma,p.recebido_centavos,p.troco_centavos,p.criado_em,p.turno_id,u.nome AS usuario_nome FROM pagamentos p LEFT JOIN usuarios u ON u.id=p.usuario_id WHERE p.criado_em>=? ORDER BY p.id DESC").all(desdeIso) as any[];
  const formas = linhas.length
    ? db.prepare(`SELECT pagamento_id,forma,valor_centavos,recebido_centavos FROM pagamentos_formas WHERE pagamento_id IN (${linhas.map(() => "?").join(",")}) ORDER BY id`).all(...linhas.map((l) => l.id)) as any[]
    : [];
  for (const linha of linhas) {
    const partes = formas.filter((f) => f.pagamento_id === linha.id);
    linha.formas = partes.length ? partes.map((f) => ({ forma: f.forma, valor_centavos: f.valor_centavos, recebido_centavos: f.recebido_centavos })) : [{ forma: linha.forma, valor_centavos: linha.total_centavos, recebido_centavos: linha.recebido_centavos }];
  }
  return linhas;
}
function financeiroDono() {
  const linhas = pagamentosComFormas(inicioDoPeriodo(30));
  const desde = (dias: number) => linhas.filter((linha) => linha.criado_em >= inicioDoPeriodo(dias));
  const despesas = db.prepare("SELECT d.*,u.nome AS criado_por_nome FROM despesas d LEFT JOIN usuarios u ON u.id=d.criado_por ORDER BY d.paga,d.vencimento,d.id DESC LIMIT 100").all() as any[];
  const resumoDespesa = (dias: number) => {
    const inicio = inicioDoPeriodo(dias).slice(0, 10);
    const doPeriodo = despesas.filter((d) => d.vencimento >= inicio);
    const total = doPeriodo.reduce((soma, d) => soma + d.valor_centavos, 0);
    const pagas = doPeriodo.filter((d) => d.paga).reduce((soma, d) => soma + d.valor_centavos, 0);
    return { despesas_centavos: total, despesas_pagas_centavos: pagas, despesas_abertas_centavos: total - pagas };
  };
  const periodo = (dias: number) => {
    const resumo = resumoPagamentos(desde(dias));
    const despesa = resumoDespesa(dias);
    return { ...resumo, ...despesa, resultado_centavos: resumo.total_centavos - despesa.despesas_pagas_centavos };
  };
  const repassesPagos = db.prepare("SELECT r.*,g.nome AS garcom_nome,p.nome AS pago_por_nome FROM repasses_pagos r JOIN usuarios g ON g.id=r.garcom_id LEFT JOIN usuarios p ON p.id=r.pago_por ORDER BY r.id DESC LIMIT 40").all();
  return {
    repasse: repasseGarcons(),
    repasses_pagos: repassesPagos,
    despesas,
    periodos: {
      hoje: periodo(1),
      "7": periodo(7),
      "30": periodo(30),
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

export function turnoAberto() {
  return (db.prepare("SELECT * FROM turnos_caixa WHERE fechado_em IS NULL ORDER BY id DESC LIMIT 1").get() as any) || null;
}
export function resumoTurno(turno: any) {
  const pagamentosTurno = db.prepare("SELECT id,forma,total_centavos FROM pagamentos WHERE turno_id=?").all(turno.id) as any[];
  const formasTurno = db.prepare("SELECT pf.forma,pf.valor_centavos FROM pagamentos_formas pf JOIN pagamentos p ON p.id=pf.pagamento_id WHERE p.turno_id=?").all(turno.id) as any[];
  const comFormas = new Set(formasTurno.length || pagamentosTurno.length
    ? (db.prepare(`SELECT DISTINCT pagamento_id FROM pagamentos_formas WHERE pagamento_id IN (${pagamentosTurno.map(() => "?").join(",") || "NULL"})`).all(...pagamentosTurno.map((p) => p.id)) as any[]).map((f) => f.pagamento_id)
    : []);
  const porForma: Record<string, { total_centavos: number; quantidade: number }> = { dinheiro: { total_centavos: 0, quantidade: 0 }, cartao: { total_centavos: 0, quantidade: 0 }, cartao_credito: { total_centavos: 0, quantidade: 0 }, cartao_debito: { total_centavos: 0, quantidade: 0 }, pix: { total_centavos: 0, quantidade: 0 } };
  for (const parte of formasTurno) { if (!porForma[parte.forma]) porForma[parte.forma] = { total_centavos: 0, quantidade: 0 }; porForma[parte.forma].total_centavos += parte.valor_centavos; porForma[parte.forma].quantidade += 1; }
  for (const pagamento of pagamentosTurno) if (!comFormas.has(pagamento.id)) { if (!porForma[pagamento.forma]) porForma[pagamento.forma] = { total_centavos: 0, quantidade: 0 }; porForma[pagamento.forma].total_centavos += pagamento.total_centavos; porForma[pagamento.forma].quantidade += 1; }
  const movimentos = db.prepare("SELECT m.*,u.nome AS usuario_nome FROM movimentacoes_caixa m LEFT JOIN usuarios u ON u.id=m.usuario_id WHERE m.turno_id=? ORDER BY m.id DESC").all(turno.id) as any[];
  const sangrias = movimentos.filter((m) => m.tipo === "sangria").reduce((soma, m) => soma + m.valor_centavos, 0);
  const suprimentos = movimentos.filter((m) => m.tipo === "suprimento").reduce((soma, m) => soma + m.valor_centavos, 0);
  const esperado = turno.fundo_centavos + porForma.dinheiro.total_centavos + suprimentos - sangrias;
  return { ...turno, por_forma: porForma, sangrias_centavos: sangrias, suprimentos_centavos: suprimentos, dinheiro_esperado_centavos: esperado, movimentacoes: movimentos };
}
function caixaAtual(comHistorico = false) {
  const turno = turnoAberto();
  const historico = comHistorico ? (db.prepare("SELECT t.*,a.nome AS aberto_por_nome,f.nome AS fechado_por_nome FROM turnos_caixa t LEFT JOIN usuarios a ON a.id=t.aberto_por LEFT JOIN usuarios f ON f.id=t.fechado_por WHERE t.fechado_em IS NOT NULL ORDER BY t.id DESC LIMIT 20").all() as any[]).map((t) => { const resumo = resumoTurno(t); return { ...resumo, movimentacoes: undefined }; }) : [];
  if (!turno) return { turno: null, historico };
  const nomes = db.prepare("SELECT a.nome AS aberto_por_nome FROM turnos_caixa t LEFT JOIN usuarios a ON a.id=t.aberto_por WHERE t.id=?").get(turno.id) as any;
  return { turno: { ...resumoTurno(turno), aberto_por_nome: nomes?.aberto_por_nome || "" }, historico };
}
function distribuir(total: number, pesos: Map<number, number>) {
  const somaPesos = [...pesos.values()].reduce((soma, valor) => soma + valor, 0);
  const resultado = new Map<number, number>();
  if (!total || !somaPesos) return resultado;
  let distribuido = 0;
  const restos: [number, number][] = [];
  for (const [id, peso] of pesos) {
    const exato = (total * peso) / somaPesos;
    const piso = Math.floor(exato);
    resultado.set(id, piso);
    distribuido += piso;
    restos.push([id, exato - piso]);
  }
  restos.sort((a, b) => b[1] - a[1]);
  for (let i = 0; distribuido < total && restos.length; i = (i + 1) % restos.length) {
    resultado.set(restos[i][0], (resultado.get(restos[i][0]) || 0) + 1);
    distribuido += 1;
  }
  return resultado;
}
function repassePeriodo(desde: string, config: Record<string, string>, periodo = "hoje") {
  const percentual = Math.min(100, Math.max(0, Number(config.repasse_percentual) || 0));
  const modo = config.repasse_modo || "compartilhado";
  const base = config.repasse_base || "mesa";
  const garcons = db.prepare("SELECT id,nome FROM usuarios WHERE papel='garcom' AND ativo=1 ORDER BY nome").all() as any[];
  const nomes = new Map(garcons.map((g) => [g.id, g.nome]));
  const pesos = new Map<number, number>();
  const somar = (id: number | null, valor: number) => { if (id && nomes.has(id) && valor > 0) pesos.set(id, (pesos.get(id) || 0) + valor); };
  const pagamentos = db.prepare("SELECT * FROM pagamentos WHERE criado_em>=? ORDER BY id").all(desde) as any[];
  const pedidosEntregues = db.prepare("SELECT * FROM pedidos WHERE estado='entregue' AND entregue_em>=? ORDER BY id").all(desde) as any[];
  const comandas = db.prepare("SELECT id,mesa_numero,aberta_por,aberta_em,checkout_em FROM comandas ORDER BY aberta_em,id").all() as any[];
  const comandaDoPagamento = (pagamento: any) => comandas.find((c) => c.id === pagamento.comanda_id) || comandas.filter((c) => c.mesa_numero === pagamento.mesa_numero && c.aberta_em <= pagamento.criado_em).pop();
  const comandaDoPedido = (pedido: any) => comandas.filter((c) => c.mesa_numero === pedido.mesa_numero && c.aberta_em <= pedido.feito_em).pop();
  let mesasForaDaRegra = 0;
  const comandasQueContam = new Set<number>();
  if (modo === "quem_abriu") {
    const esperaMs = Math.max(0, Number(config.cooldown_minutos) || 0) * 60000;
    const teto = Math.max(0, Number(config.cooldown_teto_mesas) || 0);
    const porGarcom = new Map<number, any[]>();
    for (const comanda of comandas) if (comanda.aberta_por && nomes.has(comanda.aberta_por)) porGarcom.set(comanda.aberta_por, [...(porGarcom.get(comanda.aberta_por) || []), comanda]);
    for (const lista of porGarcom.values()) {
      let ultimaQueContou = 0;
      for (const comanda of lista) {
        const abriu = new Date(comanda.aberta_em).getTime();
        const abertasAoMesmoTempo = lista.filter((outra) => outra.id !== comanda.id && new Date(outra.aberta_em).getTime() <= abriu && (!outra.checkout_em || new Date(outra.checkout_em).getTime() > abriu)).length;
        if ((esperaMs && ultimaQueContou && abriu - ultimaQueContou < esperaMs) || (teto && abertasAoMesmoTempo >= teto)) { if (comanda.aberta_em >= desde) mesasForaDaRegra += 1; continue; }
        comandasQueContam.add(comanda.id);
        ultimaQueContou = abriu;
      }
    }
  }
  let baseCentavos = 0;
  if (base === "pedido") {
    baseCentavos = pedidosEntregues.reduce((soma, pedido) => soma + pedido.total_centavos, 0);
    for (const pedido of pedidosEntregues) {
      if (modo === "quem_entregou") somar(pedido.entregue_por, pedido.total_centavos);
      else if (modo === "quem_abriu") { const comanda = comandaDoPedido(pedido); if (comanda && comandasQueContam.has(comanda.id)) somar(comanda.aberta_por, pedido.total_centavos); }
    }
  } else {
    baseCentavos = pagamentos.reduce((soma, pagamento) => soma + pagamento.total_centavos, 0);
    for (const pagamento of pagamentos) {
      if (modo === "quem_abriu") { const comanda = comandaDoPagamento(pagamento); if (comanda && comandasQueContam.has(comanda.id)) somar(comanda.aberta_por, pagamento.total_centavos); }
      else if (modo === "quem_entregou") {
        const comanda = comandaDoPagamento(pagamento);
        const daMesa = pedidosEntregues.filter((pedido) => pedido.mesa_numero === pagamento.mesa_numero && (!comanda || pedido.feito_em >= comanda.aberta_em) && pedido.entregue_em <= pagamento.criado_em);
        const somaEntregue = daMesa.reduce((soma, pedido) => soma + pedido.total_centavos, 0);
        if (somaEntregue > 0) for (const pedido of daMesa) somar(pedido.entregue_por, Math.round((pagamento.total_centavos * pedido.total_centavos) / somaEntregue));
      }
    }
  }
  if (modo === "compartilhado") {
    const participantes = new Set<number>();
    for (const pedido of pedidosEntregues) { if (nomes.has(pedido.garcom_id)) participantes.add(pedido.garcom_id); if (nomes.has(pedido.entregue_por)) participantes.add(pedido.entregue_por); }
    for (const pagamento of pagamentos) { const comanda = comandaDoPagamento(pagamento); if (comanda && nomes.has(comanda.aberta_por)) participantes.add(comanda.aberta_por); }
    const lista = participantes.size ? [...participantes] : garcons.map((g) => g.id);
    for (const id of lista) pesos.set(id, 1);
  }
  const totalRepasse = Math.round((baseCentavos * percentual) / 100);
  const valores = distribuir(totalRepasse, pesos);
  const pagos = db.prepare("SELECT * FROM repasses_pagos WHERE periodo=? AND inicio=?").all(periodo, desde.slice(0, 10)) as any[];
  return {
    periodo,
    inicio: desde.slice(0, 10),
    fim: new Date().toISOString().slice(0, 10),
    modo,
    base,
    percentual,
    base_centavos: baseCentavos,
    total_centavos: totalRepasse,
    mesas_fora_da_regra: mesasForaDaRegra,
    por_garcom: garcons.map((g) => { const pago = pagos.find((r) => r.garcom_id === g.id); return { id: g.id, nome: g.nome, valor_centavos: valores.get(g.id) || 0, pago: Boolean(pago), pago_em: pago?.pago_em || null, valor_pago_centavos: pago?.valor_centavos ?? null }; }).sort((a, b) => b.valor_centavos - a.valor_centavos),
  };
}
function repasseGarcons() {
  const config = Object.fromEntries((db.prepare("SELECT chave,valor FROM configuracoes").all() as { chave: string; valor: string }[]).map((r) => [r.chave, r.valor]));
  return { hoje: repassePeriodo(inicioDoPeriodo(1), config, "hoje"), "7": repassePeriodo(inicioDoPeriodo(7), config, "7"), "30": repassePeriodo(inicioDoPeriodo(30), config, "30") };
}

export function usuarioSelfService() {
  const existente = db.prepare("SELECT id,nome,papel FROM usuarios WHERE nome='Self-service' AND papel='garcom' ORDER BY id LIMIT 1").get() as Usuario | undefined;
  if (existente) return existente;
  const r = db.prepare("INSERT INTO usuarios(nome,papel,pin_hash,ativo,criado_em,pin_padrao) VALUES('Self-service','garcom',?,1,?,0)").run(hashPin(String(Math.floor(100000 + Math.random() * 900000))), new Date().toISOString());
  return db.prepare("SELECT id,nome,papel FROM usuarios WHERE id=?").get(Number(r.lastInsertRowid)) as Usuario;
}
export function selfServiceLiberado() {
  if (configValor("self_service_ativo", "nao") !== "sim") return { liberado: false, motivo: "Self-service desligado nas configurações do dono" };
  if (modoDemo()) return { liberado: true, motivo: "" };
  const modulos = configValor("assinatura_modulos", "").split(",").map((m) => m.trim());
  if (!modulos.includes("self-service")) return { liberado: false, motivo: "Módulo self-service não está ativo neste serviço. Fale com a Codaria para ativar o adicional." };
  return { liberado: true, motivo: "" };
}
