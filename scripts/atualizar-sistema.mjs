import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, chmodSync, closeSync, cpSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encerrarServidorAntigo } from "./encerrar-servidor-antigo.mjs";
import { garantirRegrasFirewall } from "./firewall.mjs";

export const MANIFESTO_PADRAO = "https://raw.githubusercontent.com/codariadev/codariafood/main/atualizacao.json";
const PRESERVAR = new Set(["data", ".env.local", ".atualizacao"]);

function arg(nome) {
  const i = process.argv.indexOf(nome);
  return i >= 0 ? process.argv[i + 1] : "";
}

export function compararVersoes(a, b) {
  const pa = String(a).split(".").map((n) => Number(n) || 0);
  const pb = String(b).split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  }
  return 0;
}

export function manifestoUrl(raiz, dados) {
  if (process.env.CODARIAFOOD_ATUALIZACAO_URL) return process.env.CODARIAFOOD_ATUALIZACAO_URL;
  try {
    const cfg = JSON.parse(readFileSync(path.join(dados, "config-atualizacao.json"), "utf8"));
    if (cfg?.url) return String(cfg.url);
  } catch { }
  try {
    const local = JSON.parse(readFileSync(path.join(raiz, "atualizacao.json"), "utf8"));
    if (local?.manifesto_url) return String(local.manifesto_url);
  } catch { }
  return MANIFESTO_PADRAO;
}

export async function buscarManifesto(url) {
  const semCache = (endereco) => `${endereco}${endereco.includes("?") ? "&" : "?"}t=${Date.now()}`;
  let resposta = await fetch(semCache(url), { signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!resposta.ok && url.includes("/main/atualizacao.json")) {
    resposta = await fetch(semCache(url.replace("/main/", "/fix/windows-descoberta-caixa/")), { signal: AbortSignal.timeout(15000), cache: "no-store" });
  }
  if (!resposta.ok) throw new Error(`O canal de atualização respondeu ${resposta.status}`);
  const m = await resposta.json();
  if (!m?.versao || !m?.build_id || !m?.pacote_url || !/^[a-f0-9]{64}$/i.test(String(m?.sha256 || ""))) {
    throw new Error("O manifesto de atualização veio incompleto; nada foi alterado");
  }
  return m;
}

function registrarEm(dados, mensagem) {
  const linha = `[${new Date().toISOString()}] ${mensagem}\n`;
  try { mkdirSync(dados, { recursive: true }); appendFileSync(path.join(dados, "codariafood.log"), linha); } catch { }
  process.stdout.write(linha);
}

function gravarStatus(dados, status) {
  try {
    mkdirSync(dados, { recursive: true });
    writeFileSync(path.join(dados, "atualizacao-status.json"), JSON.stringify({ ...status, em: new Date().toISOString() }, null, 2) + "\n");
  } catch { }
}


export function detalhesOperacaoAberta(dados) {
  try {
    const { DatabaseSync } = process.getBuiltinModule ? process.getBuiltinModule("node:sqlite") : {};
    if (!DatabaseSync) return { mesas: 0, pedidos: 0, aberta: false };
    const arquivo = path.join(dados, "codariafood.db");
    if (!existsSync(arquivo)) return { mesas: 0, pedidos: 0, aberta: false };
    const banco = new DatabaseSync(arquivo, { readOnly: true });
    try {
      const mesas = Number(banco.prepare("SELECT COUNT(*) AS n FROM mesas WHERE estado <> 'livre'").get()?.n || 0);
      const pedidos = Number(banco.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE estado IN ('feito','preparo','finalizado')").get()?.n || 0);
      return { mesas, pedidos, aberta: mesas > 0 || pedidos > 0 };
    } finally { banco.close(); }
  } catch { return { mesas: 0, pedidos: 0, aberta: false }; }
}

export function operacaoAberta(dados) {
  return detalhesOperacaoAberta(dados).aberta;
}

export function textoOperacaoAberta({ mesas, pedidos }) {
  const partes = [];
  if (mesas > 0) partes.push(`${mesas} mesa(s)/comanda(s) aberta(s)`);
  if (pedidos > 0) partes.push(`${pedidos} pedido(s) em andamento`);
  return partes.join(" e ");
}

// Copia de seguranca do banco antes da troca de arquivos. Nunca apaga
// copia antiga (regra do dono): cada atualizacao gera um arquivo novo.
export function backupAntesDaTroca(dados, versaoNova, registrar) {
  const arquivo = path.join(dados, "codariafood.db");
  if (!existsSync(arquivo)) return "";
  const pasta = path.join(dados, "backups");
  mkdirSync(pasta, { recursive: true });
  const carimbo = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const destino = path.join(pasta, `antes-atualizacao-${versaoNova}-${carimbo}.db`);
  const { DatabaseSync } = process.getBuiltinModule ? process.getBuiltinModule("node:sqlite") : {};
  if (!DatabaseSync) throw new Error("node:sqlite indisponivel para o backup pre-atualizacao");
  const banco = new DatabaseSync(arquivo, { readOnly: true });
  try { banco.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`); } finally { banco.close(); }
  registrar(`Atualização: cópia de segurança do banco antes da troca em ${destino} (mesas e pedidos preservados; cópias antigas nunca são apagadas).`);
  return destino;
}

function arquivoPendente(raiz) { return path.join(raiz, ".atualizacao", "pendente.json"); }
export function lerPendente(raiz) {
  try { return JSON.parse(readFileSync(arquivoPendente(raiz), "utf8")); } catch { return null; }
}
function gravarPendente(raiz, pendente) {
  mkdirSync(path.join(raiz, ".atualizacao"), { recursive: true });
  writeFileSync(arquivoPendente(raiz), JSON.stringify(pendente, null, 2) + "\n");
}
function apagarPendente(raiz) { rmSync(arquivoPendente(raiz), { force: true }); }

export function carimboAgora() {
  return new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19) + "-" + Math.random().toString(16).slice(2, 8);
}

function arquivoJournal(raiz) { return path.join(raiz, ".atualizacao", "journal.json"); }

export function lerJournal(raiz) {
  try { return JSON.parse(readFileSync(arquivoJournal(raiz), "utf8")); } catch { return null; }
}

export function gravarJournal(raiz, journal) {
  const pasta = path.join(raiz, ".atualizacao");
  mkdirSync(pasta, { recursive: true });
  const temporario = path.join(pasta, `journal.json.tmp-${process.pid}`);
  const conteudo = JSON.stringify({ ...journal, atualizado_em: new Date().toISOString() }, null, 2) + "\n";
  const descritor = openSync(temporario, "w");
  try { writeFileSync(descritor, conteudo); fsyncSync(descritor); } finally { closeSync(descritor); }
  renameSync(temporario, arquivoJournal(raiz));
  try { const pastaDescritor = openSync(pasta, "r"); try { fsyncSync(pastaDescritor); } finally { closeSync(pastaDescritor); } } catch { }
  return journal;
}

function buildDaRaiz(raiz) {
  try { return String(JSON.parse(readFileSync(path.join(raiz, "pacote-pronto.json"), "utf8")).build_id || ""); } catch { return ""; }
}

export function raizCompleta(raiz) {
  return existsSync(path.join(raiz, "server.js"))
    && existsSync(path.join(raiz, "pacote-pronto.json"))
    && existsSync(path.join(raiz, "scripts", "iniciar.mjs"))
    && existsSync(path.join(raiz, "node_modules", "next", "package.json"));
}

function garantirExecutaveis(raiz) {
  for (const nome of ["instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh"]) {
    try { chmodSync(path.join(raiz, nome), 0o755); } catch { }
  }
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export function motivoSimples(erro) {
  const texto = String(erro?.message || erro || "");
  if (/identificar o processo|administrador|permiss|EPERM|EACCES/i.test(texto)) return "Não consegui encerrar o servidor antigo para trocar os arquivos. Feche o CodariaFood, abra de novo pelo atalho e toque em Atualizar agora; se repetir, abra o atalho como administrador uma vez.";
  if (/porta 3100.*outro programa/i.test(texto)) return "Outro programa está usando a porta do CodariaFood neste computador. Feche esse programa e tente de novo.";
  if (/hash/i.test(texto)) return "O pacote baixado veio diferente do publicado e foi descartado por segurança. Nada mudou; tento baixar de novo na próxima abertura.";
  if (/download|canal|respondeu|fetch|network|internet/i.test(texto)) return "Não consegui baixar a versão nova agora. Confira a internet do caixa; tento de novo sozinho na próxima abertura.";
  if (/descompactar|tar/i.test(texto)) return "O pacote baixado não abriu neste computador e nada foi alterado. Tento de novo na próxima abertura.";
  if (/build esperado|não respondeu/i.test(texto)) return "A versão nova não abriu neste computador, então voltei para a anterior, sem perder dados.";
  if (/EBUSY|em uso|locked/i.test(texto)) return "Algum arquivo do sistema estava em uso durante a troca. Feche o CodariaFood e abra de novo pelo atalho.";
  if (/backup|VACUUM|antes-atualizacao/i.test(texto)) return "Não consegui fazer a cópia de segurança do banco antes de atualizar, então não troquei nada. Confira o espaço livre em disco e toque em Atualizar agora de novo.";
  return "Não consegui atualizar agora. O sistema segue na versão atual, sem perder dados, e tento de novo na próxima abertura.";
}

export function portaSistema() {
  const porta = Number(process.env.CODARIAFOOD_PORTA || 3100);
  return Number.isInteger(porta) && porta > 0 && porta < 65536 ? porta : 3100;
}

async function aguardarBuild(buildEsperado, limiteMs = 90000) {
  const limite = Date.now() + limiteMs;
  while (Date.now() < limite) {
    try {
      const r = await fetch(`http://127.0.0.1:${portaSistema()}/api/login`, { signal: AbortSignal.timeout(2000) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.sistema === "codariafood" && String(d.build_id || "") === buildEsperado) return true;
    } catch { }
    await esperar(800);
  }
  return false;
}

// Como o servidor novo sobe depois da troca. No Linux ele NAO pode nascer
// filho solto do atualizador: o atualizador roda numa unidade transitoria
// do systemd (systemd-run) e, quando ele termina, o systemd encerra o grupo
// inteiro -- o servidor novo respondia, a tela mostrava "atualizado" e
// segundos depois caia (banner "servidor local nao respondeu", F5 na tela
// sem conexao, so voltava forcando fechar e abrir). Servidor tem que subir
// pelo servico codariafood.service (Restart=on-failure) ou, sem servico,
// numa unidade transitoria propria, fora do grupo do atualizador.
export function planoSubidaServidor({ plataforma = process.platform, raiz, unidadeServico = "" } = {}) {
  if (plataforma !== "linux") return { modo: "direto" };
  const iniciar = path.join(raiz, "scripts", "iniciar.mjs");
  if (unidadeServico && unidadeServico.replace(/\\/g, "/").includes(iniciar.replace(/\\/g, "/"))) return { modo: "servico" };
  return { modo: "unidade-propria" };
}

function subirServidor(raiz, dados, registrar = (m) => registrarEm(dados, m)) {
  if (process.platform === "linux" && process.env.CODARIAFOOD_SEM_SYSTEMD !== "1") {
    let unidadeServico = "";
    try {
      const cat = spawnSync("systemctl", ["--user", "cat", "codariafood.service"], { encoding: "utf8", timeout: 10000 });
      if (cat.status === 0) unidadeServico = String(cat.stdout || "");
    } catch { }
    const plano = planoSubidaServidor({ raiz, unidadeServico });
    if (plano.modo === "servico") {
      const r = spawnSync("systemctl", ["--user", "restart", "codariafood.service"], { encoding: "utf8", timeout: 30000 });
      registrar(r.status === 0
        ? "Atualização: servidor novo subindo pelo serviço codariafood.service (fora do grupo do atualizador, com reinício automático se cair)."
        : `Atualização: systemctl restart codariafood.service falhou (${String(r.stderr || r.error?.message || r.status).trim().slice(0, 200)}); subindo em unidade própria.`);
      if (r.status === 0) return;
    }
    const unidade = `codariafood-servidor-${Date.now()}`;
    const r = spawnSync("systemd-run", ["--user", "--collect", "--quiet", `--unit=${unidade}`, `--working-directory=${raiz}`, `--setenv=CODARIAFOOD_DATA_DIR=${dados}`, process.execPath, path.join(raiz, "scripts", "iniciar.mjs")], { encoding: "utf8", timeout: 15000 });
    if (r.status === 0) {
      registrar(`Atualização: servidor novo subindo em unidade própria ${unidade} (fora do grupo do atualizador).`);
      return;
    }
    registrar(`Atualização: systemd-run falhou (${String(r.stderr || r.error?.message || r.status).trim().slice(0, 200)}); subindo direto como último recurso.`);
  }
  const filho = spawn(process.execPath, [path.join(raiz, "scripts", "iniciar.mjs")], {
    cwd: raiz, stdio: "ignore", detached: true, windowsHide: true,
    env: { ...process.env, CODARIAFOOD_DATA_DIR: dados, CODARIAFOOD_PORTA: String(portaSistema()) },
  });
  filho.unref();
}

function moverEntradas(origem, destino, { preservar = false } = {}) {
  mkdirSync(destino, { recursive: true });
  for (const nome of readdirSync(origem)) {
    if (PRESERVAR.has(nome)) continue;
    const de = path.join(origem, nome);
    const para = path.join(destino, nome);
    if (existsSync(para)) renameSync(para, `${para}.conflito-${carimboAgora()}`);
    try { renameSync(de, para); }
    catch { cpSync(de, para, { recursive: true }); rmSync(de, { recursive: true, force: true }); }
  }
}

function extrair(arquivo, destino) {
  mkdirSync(destino, { recursive: true });
  const tar = spawnSync("tar", ["-xzf", arquivo, "-C", destino], { encoding: "utf8", windowsHide: true, timeout: 180000 });
  if (tar.status !== 0) throw new Error(`Não consegui descompactar o pacote baixado: ${String(tar.stderr || tar.error?.message || "").slice(0, 300)}`);
  const entradas = readdirSync(destino);
  if (entradas.length === 1 && statSync(path.join(destino, entradas[0])).isDirectory()) return path.join(destino, entradas[0]);
  return destino;
}

// Pacote completo autossuficiente: server.js sem node_modules/next e o
// defeito da 0.3.15. Sem as dependencias dentro, nao troca nada.
export function pacoteCompleto(pasta) {
  return existsSync(path.join(pasta, "server.js"))
    && existsSync(path.join(pasta, "pacote-pronto.json"))
    && existsSync(path.join(pasta, "scripts", "iniciar.mjs"))
    && existsSync(path.join(pasta, "node_modules", "next", "package.json"))
    && existsSync(path.join(pasta, "node_modules", "react", "package.json"));
}

export function validarPacoteNovo(pasta, buildEsperado = "") {
  if (!pacoteCompleto(pasta)) return { ok: false, motivo: "pacote incompleto (falta server.js, pacote-pronto.json, scripts/iniciar.mjs ou node_modules/next/react)" };
  let pacote = {};
  try { pacote = JSON.parse(readFileSync(path.join(pasta, "pacote-pronto.json"), "utf8")); } catch { return { ok: false, motivo: "pacote-pronto.json ilegivel" }; }
  if (!pacote.build_id || !pacote.versao) return { ok: false, motivo: "pacote-pronto.json sem versao/build_id" };
  if (buildEsperado && String(pacote.build_id) !== String(buildEsperado)) return { ok: false, motivo: `build do pacote (${pacote.build_id}) diferente do anunciado (${buildEsperado})` };
  return { ok: true, versao: String(pacote.versao), build_id: String(pacote.build_id) };
}

export function restaurarAnterior({ raiz, anterior, registrar = () => {}, permitirAnteriorParcial = false }) {
  if (!anterior || !existsSync(anterior) || (!permitirAnteriorParcial && !raizCompleta(anterior))) {
    throw new Error(`Versao anterior guardada nao esta completa em ${anterior || "(sem caminho)"}; nada foi restaurado por cima`);
  }
  const falhou = path.join(raiz, ".atualizacao", `falhou-${carimboAgora()}`);
  mkdirSync(falhou, { recursive: true });
  let moveuAlgo = false;
  if (!permitirAnteriorParcial) {
    for (const nome of readdirSync(raiz)) {
      if (PRESERVAR.has(nome)) continue;
      renameSync(path.join(raiz, nome), path.join(falhou, nome));
      moveuAlgo = true;
    }
  }
  moverEntradas(anterior, raiz);
  garantirExecutaveis(raiz);
  if (!raizCompleta(raiz)) throw new Error("Raiz continuou incompleta depois de restaurar a versao anterior");
  registrar(`Rollback: versao anterior restaurada de ${anterior}; codigo que falhou guardado em ${moveuAlgo ? falhou : "(raiz ja estava vazia)"}, dados intactos.`);
  return { falhou: moveuAlgo ? falhou : "" };
}

export function rollbackJournal({ raiz, dados, registrar = (m) => registrarEm(dados, m), motivo = "health falhou" }) {
  const journal = lerJournal(raiz);
  if (!journal?.anterior) throw new Error("Sem journal de atualizacao com versao anterior para voltar");
  registrar(`Atualizacao: voltando para a versao anterior (${motivo}).`);
  const resultado = restaurarAnterior({ raiz, anterior: journal.anterior, registrar, permitirAnteriorParcial: journal.fase === "movendo-anterior" });
  const tentativas = Number(journal.tentativas || 0) + 1;
  gravarJournal(raiz, { ...journal, fase: "revertida", motivo_rollback: motivo, tentativas, falhou: resultado.falhou });
  if (journal.para_versao && journal.para_build) {
    gravarPendente(raiz, { versao: journal.para_versao, build_id: journal.para_build, preparada_em: new Date().toISOString(), tentativas });
  }
  gravarStatus(dados, { estado: "erro", detalhe: "A versao nova nao subiu neste computador, entao voltei para a anterior, sem perder dados.", versao_atual: journal.de_versao || "", versao_nova: journal.para_versao || "", rollback: true, tentativas });
  return { revertido: true, tentativas, ...resultado };
}

export function confirmarHealthJournal({ raiz, dados, registrar = (m) => registrarEm(dados, m) }) {
  const journal = lerJournal(raiz);
  if (!journal || journal.fase !== "aguardando-health") return { confirmado: false };
  if (buildDaRaiz(raiz) !== String(journal.para_build || "")) return { confirmado: false };
  gravarJournal(raiz, { ...journal, fase: "concluida", confirmado_em: new Date().toISOString() });
  apagarPendente(raiz);
  gravarStatus(dados, { estado: "concluida", detalhe: `Atualizado para a versao ${journal.para_versao}`, versao_atual: journal.para_versao, versao_nova: journal.para_versao, build_id: journal.para_build });
  registrar(`Atualizacao confirmada pelo health: CodariaFood ${journal.para_versao} respondendo. Versao anterior guardada em ${journal.anterior} para emergencia.`);
  return { confirmado: true };
}

function anteriorLegadoCompleto(raiz) {
  const pasta = path.join(raiz, ".atualizacao");
  if (!existsSync(pasta)) return "";
  const candidatos = readdirSync(pasta)
    .filter((nome) => nome === "anterior" || nome.startsWith("anterior-"))
    .map((nome) => path.join(pasta, nome))
    .filter((caminho) => raizCompleta(caminho))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return candidatos[0] || "";
}

export function recuperarRaizParcial({ raiz, dados, registrar = (m) => registrarEm(dados, m) }) {
  const journal = lerJournal(raiz);
  if (!journal) {
    if (!raizCompleta(raiz)) {
      const anterior = anteriorLegadoCompleto(raiz);
      if (anterior) {
        registrar(`Recuperacao na abertura: raiz incompleta sem journal; restaurando a versao anterior guardada em ${anterior}.`);
        restaurarAnterior({ raiz, anterior, registrar });
        gravarJournal(raiz, { fase: "revertida", anterior, motivo_rollback: "raiz parcial sem journal", tentativas: 1 });
        return { recuperado: true, anterior };
      }
      registrar("Recuperacao na abertura: raiz incompleta e nenhuma versao anterior completa guardada; seguindo para o iniciador reportar o erro.");
      return { recuperado: false, raizParcial: true };
    }
    return { recuperado: false };
  }
  const fasesDeTroca = ["preparada", "backup-feito", "movendo-anterior", "movendo-nova", "trocando"];
  if (fasesDeTroca.includes(journal.fase) && journal.anterior && existsSync(journal.anterior)) {
    if (journal.fase === "preparada" || journal.fase === "backup-feito") {
      if (raizCompleta(raiz) && buildDaRaiz(raiz) === String(journal.de_build || "")) {
        gravarJournal(raiz, { ...journal, fase: "revertida", motivo_rollback: "interrompida antes da troca" });
        registrar("Recuperacao na abertura: atualizacao interrompida antes da troca; versao atual intacta.");
        return { recuperado: false, interrompidaAntesDaTroca: true };
      }
    }
    registrar(`Recuperacao na abertura: troca interrompida na fase ${journal.fase} (queda de energia ou fechamento no meio); restaurando a versao anterior.`);
    return { recuperado: true, ...rollbackJournal({ raiz, dados, registrar, motivo: `troca interrompida na fase ${journal.fase}` }) };
  }
  if (journal.fase === "aguardando-health") {
    if (!raizCompleta(raiz) || buildDaRaiz(raiz) !== String(journal.para_build || "")) {
      registrar("Recuperacao na abertura: versao nova incompleta ou build divergente do journal; restaurando a anterior.");
      return { recuperado: true, ...rollbackJournal({ raiz, dados, registrar, motivo: "raiz parcial apos a troca" }) };
    }
    const tentativasHealth = Number(journal.tentativas_health || 0) + 1;
    if (tentativasHealth > 2) {
      registrar(`Recuperacao na abertura: versao nova ja abriu ${tentativasHealth - 1} vez(es) sem confirmar health; voltando para a anterior.`);
      return { recuperado: true, ...rollbackJournal({ raiz, dados, registrar, motivo: "health nunca confirmado" }) };
    }
    gravarJournal(raiz, { ...journal, tentativas_health: tentativasHealth });
    registrar(`Atualizacao aguardando health (tentativa de abertura ${tentativasHealth}); o iniciador confirma ou volta para a anterior.`);
    return { recuperado: false, aguardandoHealth: true, tentativasHealth };
  }
  return { recuperado: false };
}

function stagingPreparado(raiz, buildEsperado) {
  const staging = path.join(raiz, ".atualizacao", "nova");
  if (!existsSync(staging)) return "";
  const entradas = readdirSync(staging);
  const novaRaiz = entradas.length === 1 && statSync(path.join(staging, entradas[0])).isDirectory() ? path.join(staging, entradas[0]) : staging;
  try {
    const pacote = JSON.parse(readFileSync(path.join(novaRaiz, "pacote-pronto.json"), "utf8"));
    if (String(pacote.build_id) === String(buildEsperado) && pacoteCompleto(novaRaiz)) return novaRaiz;
  } catch { }
  return "";
}

export async function atualizar({ raiz, dados, url, registrar = (m) => registrarEm(dados, m), forcarFalhaAposTroca = false, somentePreparar = false, naoSubir = false, usarPreparada = false, permitirOperacaoAberta = false }) {
  const status = (estado, detalhe, extra = {}) => gravarStatus(dados, { estado, detalhe, ...extra });
  status("verificando", "Verificando se há versão nova");
  // Pacote ja baixado e conferido (preparar em segundo plano) e reaproveitado
  // tambem no clique manual: baixar de novo so atrasava e parecia loop.
  // Se o staging estiver incompleto, busca o manifesto de verdade e baixa.
  const pendenteExistente = lerPendente(raiz);
  const pendenteInicial = pendenteExistente && stagingPreparado(raiz, pendenteExistente.build_id) ? pendenteExistente : null;
  const manifesto = pendenteInicial && usarPreparada
    ? { versao: pendenteInicial.versao, build_id: pendenteInicial.build_id, pacote_url: "", sha256: "" }
    : await buscarManifesto(url);
  let atual = {};
  try { atual = JSON.parse(readFileSync(path.join(raiz, "pacote-pronto.json"), "utf8")); } catch { }
  const versaoAtual = String(atual.versao || "");
  const buildAtual = String(atual.build_id || "");
  if (compararVersoes(manifesto.versao, versaoAtual) <= 0 && String(manifesto.build_id) === buildAtual) {
    status("atualizado", `Você já está na versão ${versaoAtual}`, { versao_atual: versaoAtual });
    return { atualizado: false, manifesto };
  }
  if (compararVersoes(manifesto.versao, versaoAtual) < 0) throw new Error("O canal ofereceu uma versão mais antiga; nada foi alterado");

  const pasta = path.join(raiz, ".atualizacao");
  const arquivo = path.join(pasta, `codariafood-${manifesto.versao}.tar.gz`);
  const staging = path.join(pasta, "nova");
  const anterior = path.join(pasta, `anterior-${carimboAgora()}`);
  const reaproveitar = pendenteInicial && String(pendenteInicial.build_id) === String(manifesto.build_id) ? stagingPreparado(raiz, manifesto.build_id) : "";
  if (!reaproveitar) rmSync(staging, { recursive: true, force: true });
  mkdirSync(pasta, { recursive: true });

  let novaRaiz = reaproveitar || staging;
  const stagingPronto = Boolean(reaproveitar);
  if (stagingPronto) registrar(`Atualização ${manifesto.versao} já estava baixada e conferida neste caixa; reaproveitando sem baixar de novo.`);
  if (!stagingPronto) {
  status("baixando", `Baixando a versão ${manifesto.versao}`, { versao_atual: versaoAtual, versao_nova: manifesto.versao });
  registrar(`Atualização: baixando CodariaFood ${manifesto.versao} (build ${manifesto.build_id}).`);
  const resposta = await fetch(manifesto.pacote_url, { signal: AbortSignal.timeout(300000) });
  if (!resposta.ok) throw new Error(`O download da atualização respondeu ${resposta.status}; nada foi alterado`);
  const bytes = Buffer.from(await resposta.arrayBuffer());
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (hash.toLowerCase() !== String(manifesto.sha256).toLowerCase()) {
    throw new Error("O pacote baixado não confere com o hash publicado; nada foi alterado");
  }
  writeFileSync(arquivo, bytes);
  registrar(`Atualização: pacote conferido pelo SHA-256 (${bytes.length} bytes).`);

  status("preparando", "Preparando a versão nova sem tocar nos dados", { versao_atual: versaoAtual, versao_nova: manifesto.versao });
  novaRaiz = extrair(arquivo, staging);
  const pacoteNovo = JSON.parse(readFileSync(path.join(novaRaiz, "pacote-pronto.json"), "utf8"));
  if (String(pacoteNovo.build_id) !== String(manifesto.build_id) || !pacoteCompleto(novaRaiz)) {
    throw new Error("O pacote baixado não é a versão anunciada ou veio incompleto (sem node_modules/next); nada foi alterado");
  }

  }
  const apkNovo = path.join(novaRaiz, "public", "downloads", "codariafood-garcom.apk");
  const apkAtual = path.join(raiz, "public", "downloads", "codariafood-garcom.apk");
  if ((!existsSync(apkNovo) || statSync(apkNovo).size === 0) && existsSync(apkAtual) && statSync(apkAtual).size > 0) {
    mkdirSync(path.dirname(apkNovo), { recursive: true });
    cpSync(apkAtual, apkNovo);
    const jsonAtual = path.join(raiz, "public", "downloads", "codariafood-garcom.json");
    if (existsSync(jsonAtual)) cpSync(jsonAtual, path.join(novaRaiz, "public", "downloads", "codariafood-garcom.json"));
    registrar("Atualização: pacote novo veio sem o APK do garçom; mantido o APK que já estava neste caixa para o QR não quebrar.");
  }
  const pendenteAnterior = lerPendente(raiz);
  const tentativasAnteriores = process.env.CODARIAFOOD_ATUALIZACAO_MANUAL
    ? 0
    : pendenteAnterior?.build_id === manifesto.build_id ? Number(pendenteAnterior.tentativas || 0) : 0;
  gravarPendente(raiz, { versao: manifesto.versao, build_id: manifesto.build_id, preparada_em: new Date().toISOString(), tentativas: tentativasAnteriores });
  const operacao = detalhesOperacaoAberta(dados);
  if (somentePreparar) {
    status("pronta", operacao.aberta ? `Atualização ${manifesto.versao} baixada e conferida. Há ${textoOperacaoAberta(operacao)}: toque em Atualizar agora e confirme para atualizar mesmo assim (mesas e pedidos ficam guardados), ou ela entra sozinha ao encerrar e reabrir pelo atalho.` : `Atualização ${manifesto.versao} baixada e conferida. Ela entra sozinha ao encerrar e reabrir pelo atalho, ou toque em Atualizar agora.`, { versao_atual: versaoAtual, versao_nova: manifesto.versao, operacao });
    registrar(`Atualização ${manifesto.versao} preparada em segundo plano; aplica na próxima abertura ou no Atualizar agora confirmado pelo dono.`);
    return { atualizado: false, preparada: true, manifesto };
  }
  // Mesa/pedido aberto NAO e mais refem eterno: os dados vivem no banco
  // local (pasta data, fora da troca) e a troca e so de codigo. Sem
  // confirmacao do dono, adia; com confirmacao explicita, aplica com
  // backup pre-troca e as mesas voltam exatamente como estavam.
  if (operacao.aberta && !permitirOperacaoAberta) {
    status("pronta", `Atualização ${manifesto.versao} pronta. Há ${textoOperacaoAberta(operacao)}: toque em Atualizar agora e confirme para atualizar mesmo assim (mesas e pedidos ficam guardados), ou ela entra sozinha ao encerrar e reabrir pelo atalho.`, { versao_atual: versaoAtual, versao_nova: manifesto.versao, operacao });
    registrar(`Atualização adiada sem confirmação do dono: ${textoOperacaoAberta(operacao)}.`);
    return { atualizado: false, preparada: true, aguardandoFechar: true, operacao, manifesto };
  }
  if (operacao.aberta) registrar(`Atualização com operação aberta confirmada pelo dono: ${textoOperacaoAberta(operacao)}. Trocando só o código; banco, mesas, pedidos e sessão ficam na pasta data.`);
  const validacao = validarPacoteNovo(novaRaiz, manifesto.build_id);
  if (!validacao.ok) throw new Error(`Pacote novo recusado antes de encerrar o servidor: ${validacao.motivo}; nada foi alterado`);
  registrar(`Atualização: pacote novo validado antes de encerrar o servidor (versão ${validacao.versao}, build ${validacao.build_id}, completo).`);
  status("trocando", "Encerrando o servidor antigo e trocando os arquivos. Os dados do restaurante ficam intactos.", { versao_atual: versaoAtual, versao_nova: manifesto.versao });
  let trocaComecou = false;
  const journalBase = {
    de_versao: versaoAtual, de_build: buildAtual,
    para_versao: String(manifesto.versao), para_build: String(manifesto.build_id),
    anterior, tentativas: tentativasAnteriores, tentativas_health: 0,
    iniciado_em: new Date().toISOString(),
  };
  try {
    gravarJournal(raiz, { ...journalBase, fase: "preparada" });
    backupAntesDaTroca(dados, manifesto.versao, registrar);
    gravarJournal(raiz, { ...journalBase, fase: "backup-feito" });
    await encerrarServidorAntigo({ raiz, motivo: "atualizacao pelo sistema", registrar });
    mkdirSync(anterior, { recursive: true });
    trocaComecou = true;
    gravarJournal(raiz, { ...journalBase, fase: "movendo-anterior" });
    moverEntradas(raiz, anterior, { preservar: true });
    gravarJournal(raiz, { ...journalBase, fase: "movendo-nova" });
    moverEntradas(novaRaiz, raiz);
    garantirExecutaveis(raiz);
    if (!raizCompleta(raiz) || buildDaRaiz(raiz) !== String(manifesto.build_id)) {
      throw new Error("Raiz ficou incompleta ou com build divergente depois da troca");
    }
    gravarJournal(raiz, { ...journalBase, fase: "aguardando-health" });
    if (forcarFalhaAposTroca) throw new Error("Falha simulada depois da troca (teste de rollback)");
    registrar("Atualização: arquivos trocados, pasta data e configurações preservadas. Reaplicando as regras de firewall TCP 3100/UDP 3101 e subindo a versão nova.");
    garantirRegrasFirewall({ dados, registrar });
    if (!naoSubir) {
      subirServidor(raiz, dados, registrar);
      if (!(await aguardarBuild(String(manifesto.build_id)))) throw new Error("A versão nova não respondeu com o build esperado");
    }
  } catch (erro) {
    const motivo = motivoSimples(erro);
    registrar(`Atualização falhou (${erro.message}). Motivo mostrado ao dono: ${motivo}`);
    let voltou = false;
    if (trocaComecou) {
      status("voltando", "A versão nova não subiu. Voltando para a anterior, sem perder dados.", { versao_atual: versaoAtual, versao_nova: manifesto.versao });
      try { await encerrarServidorAntigo({ raiz, motivo: "rollback da atualizacao", registrar }); } catch { }
      restaurarAnterior({ raiz, anterior, registrar });
      gravarJournal(raiz, { ...journalBase, fase: "revertida", motivo_rollback: erro.message, tentativas: Number(lerPendente(raiz)?.tentativas || 0) + 1 });
      if (!naoSubir) { subirServidor(raiz, dados, registrar); voltou = buildAtual ? await aguardarBuild(buildAtual, 60000) : false; }
    } else if (!naoSubir) {
      // Falhou antes de trocar (ex.: nao encerrou o servidor antigo): a
      // instalacao esta intacta. So sobe de novo se ninguem respondeu,
      // para nao duplicar supervisor com o servidor antigo ainda no ar.
      voltou = buildAtual ? await aguardarBuild(buildAtual, 5000) : false;
      if (!voltou) {
        subirServidor(raiz, dados, registrar);
        voltou = buildAtual ? await aguardarBuild(buildAtual, 60000) : false;
      }
    }
    const tentativas = Number(lerPendente(raiz)?.tentativas || 0) + 1;
    gravarPendente(raiz, { versao: manifesto.versao, build_id: manifesto.build_id, preparada_em: new Date().toISOString(), tentativas });
    if (tentativas >= 3) registrar(`Atualização ${manifesto.versao} falhou ${tentativas} vezes; paro de tentar sozinho nesta versão. O botão Atualizar agora tenta de novo quando o dono pedir.`);
    status("erro", motivo, { versao_atual: versaoAtual, versao_nova: manifesto.versao, rollback: voltou, tentativas, detalhe_tecnico: erro.message });
    throw erro;
  }
  apagarPendente(raiz);
  if (naoSubir) {
    status("aguardando-health", `Versão ${manifesto.versao} trocada; o iniciador confirma o health ou volta para a anterior.`, { versao_atual: versaoAtual, versao_nova: manifesto.versao, build_id: manifesto.build_id });
    registrar("Atualização trocada na abertura, aguardando health do iniciador: se a versão nova não subir, ele volta para a anterior sozinho.");
    return { atualizado: true, aguardandoHealth: true, manifesto };
  }
  confirmarHealthJournal({ raiz, dados, registrar });
  rmSync(path.join(dados, "atualizacao-agendada.json"), { force: true });
  // Primeiro inicio pos-atualizacao: a abertura da versao nova le esta
  // marca, envia os logs desse primeiro inicio para o Admin Food e apaga
  // a marca. Fica na pasta data, que a troca de arquivos nunca apaga.
  try {
    writeFileSync(path.join(dados, "primeiro-inicio-pos-atualizacao.json"), JSON.stringify({ versao: manifesto.versao, build_id: manifesto.build_id, de_versao: versaoAtual, de_build_id: buildAtual, atualizado_em: new Date().toISOString() }, null, 2) + "\n");
  } catch { }
  status("concluida", `Atualizado para a versão ${manifesto.versao}`, { versao_atual: manifesto.versao, versao_nova: manifesto.versao, build_id: manifesto.build_id });
  registrar(`Atualização concluída: CodariaFood ${manifesto.versao} respondendo. Versão anterior guardada em ${anterior} para emergência.`);
  return { atualizado: true, manifesto };
}


export async function prepararAtualizacao(opcoes) {
  return atualizar({ ...opcoes, somentePreparar: true });
}

// Atualizacao surgindo com o sistema aberto NAO baixa na hora: so agenda
// para o proximo inicio e avisa. Quem baixa e aplica e a abertura do
// caixa, antes de abrir qualquer tela (ou o Atualizar agora do dono).
export async function agendarAtualizacao({ raiz, dados, url, registrar = (m) => registrarEm(dados, m) }) {
  const manifesto = await buscarManifesto(url);
  let atual = {};
  try { atual = JSON.parse(readFileSync(path.join(raiz, "pacote-pronto.json"), "utf8")); } catch { }
  const versaoAtual = String(atual.versao || "");
  const buildAtual = String(atual.build_id || "");
  const disponivel = String(manifesto.build_id) !== buildAtual && buildAtual !== ""
    && compararVersoes(manifesto.versao, versaoAtual) >= 0;
  if (!disponivel) return { agendada: false, manifesto };
  const arquivoAgendada = path.join(dados, "atualizacao-agendada.json");
  let jaAgendada = null;
  try { jaAgendada = JSON.parse(readFileSync(arquivoAgendada, "utf8")); } catch { }
  if (String(jaAgendada?.build_id || "") !== String(manifesto.build_id)) {
    mkdirSync(dados, { recursive: true });
    writeFileSync(arquivoAgendada, JSON.stringify({ versao: manifesto.versao, build_id: manifesto.build_id, agendada_em: new Date().toISOString() }, null, 2) + "\n");
    registrar(`Atualização ${manifesto.versao} encontrada com o sistema aberto: agendada para o próximo início, sem baixar agora. Aplica na próxima abertura, antes de abrir o sistema.`);
  }
  gravarStatus(dados, { estado: "agendada", detalhe: `Atualização ${manifesto.versao} agendada: ela baixa e aplica na próxima abertura, antes de abrir o sistema. Nada baixa agora, com o sistema aberto.`, versao_atual: versaoAtual, versao_nova: manifesto.versao });
  return { agendada: true, manifesto };
}

export async function aplicarPendenteNaAbertura({ raiz, dados, url, registrar = (m) => registrarEm(dados, m) }) {
  const recuperacao = recuperarRaizParcial({ raiz, dados, registrar });
  if (recuperacao.recuperado) return { atualizado: false, recuperado: true };
  const pendente = lerPendente(raiz);
  if (!pendente) return { atualizado: false };
  if (Number(pendente.tentativas || 0) >= 3) {
    registrar(`Atualização ${pendente.versao} já falhou ${pendente.tentativas} vezes; não tento sozinho de novo nesta versão. O dono pode tocar em Atualizar agora.`);
    return { atualizado: false, tentativasEsgotadas: true };
  }
  // Na abertura o servidor ainda nao subiu: mesa/pedido "aberto" e estado
  // guardado no banco (ex.: mesa de teste esquecida), nao servico ao vivo.
  // Bloquear aqui prendia a atualizacao para sempre. A troca e so de
  // codigo, com backup pre-troca, e as mesas voltam como estavam.
  // Unico bloqueio: outro CodariaFood ja respondendo (atalho clicado com o
  // sistema no ar) — trocar arquivo debaixo de servidor vivo e o que
  // gerava loop/corrupcao; nesse caso quem aplica e o Atualizar agora.
  try {
    const r = await fetch(`http://127.0.0.1:${portaSistema()}/api/login`, { signal: AbortSignal.timeout(1500) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.sistema === "codariafood") {
      registrar(`Atualização ${pendente.versao} pronta, mas já há um CodariaFood respondendo na porta 3100 (build ${d.build_id || "?"}); não troco arquivos com o servidor no ar. Aplica no Atualizar agora ou ao encerrar e reabrir pelo atalho.`);
      return { atualizado: false, servidorNoAr: true };
    }
  } catch { }
  const operacao = detalhesOperacaoAberta(dados);
  registrar(`Aplicando atualização preparada ${pendente.versao} antes de começar a operar${operacao.aberta ? ` (há ${textoOperacaoAberta(operacao)} guardado(s) no banco; ficam preservados)` : ""}.`);
  return atualizar({ raiz, dados, url, registrar, naoSubir: true, usarPreparada: true, permitirOperacaoAberta: true });
}

const executadoDireto = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  const raiz = path.resolve(arg("--raiz") || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const dados = path.resolve(arg("--dados") || process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data"));
  const url = arg("--url") || manifestoUrl(raiz, dados);
  const tarefa = process.argv.includes("--recuperar")
    ? Promise.resolve(recuperarRaizParcial({ raiz, dados }))
    : process.argv.includes("--rollback-journal")
    ? Promise.resolve(rollbackJournal({ raiz, dados, motivo: arg("--motivo") || "health falhou na abertura" }))
    : process.argv.includes("--confirmar-health")
    ? Promise.resolve(confirmarHealthJournal({ raiz, dados }))
    : process.argv.includes("--agendar")
    ? agendarAtualizacao({ raiz, dados, url })
    : process.argv.includes("--preparar")
    ? prepararAtualizacao({ raiz, dados, url })
    : process.argv.includes("--aplicar-pendente")
      ? aplicarPendenteNaAbertura({ raiz, dados, url })
      : atualizar({ raiz, dados, url, permitirOperacaoAberta: process.argv.includes("--permitir-operacao-aberta") || process.env.CODARIAFOOD_ATUALIZACAO_PERMITIR_OPERACAO === "1" });
  tarefa.catch((erro) => {
    registrarEm(dados, `ERRO na atualização: ${erro.message}`);
    const statusArquivo = path.join(dados, "atualizacao-status.json");
    let jaGravado = false;
    try { jaGravado = JSON.parse(readFileSync(statusArquivo, "utf8")).estado === "erro"; } catch { }
    if (!jaGravado && !process.argv.includes("--preparar") && !process.argv.includes("--agendar")) gravarStatus(dados, { estado: "erro", detalhe: motivoSimples(erro), detalhe_tecnico: erro.message });
    process.exit(1);
  });
}
