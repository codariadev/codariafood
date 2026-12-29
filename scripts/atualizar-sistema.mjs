import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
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


export function operacaoAberta(dados) {
  try {
    const { DatabaseSync } = process.getBuiltinModule ? process.getBuiltinModule("node:sqlite") : {};
    if (!DatabaseSync) return false;
    const arquivo = path.join(dados, "codariafood.db");
    if (!existsSync(arquivo)) return false;
    const banco = new DatabaseSync(arquivo, { readOnly: true });
    try {
      const mesas = banco.prepare("SELECT COUNT(*) AS n FROM mesas WHERE estado <> 'livre'").get();
      const pedidos = banco.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE estado IN ('feito','preparo','finalizado')").get();
      return Number(mesas?.n || 0) > 0 || Number(pedidos?.n || 0) > 0;
    } finally { banco.close(); }
  } catch { return false; }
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
  return "Não consegui atualizar agora. O sistema segue na versão atual, sem perder dados, e tento de novo na próxima abertura.";
}

async function aguardarBuild(buildEsperado, limiteMs = 90000) {
  const limite = Date.now() + limiteMs;
  while (Date.now() < limite) {
    try {
      const r = await fetch("http://127.0.0.1:3100/api/login", { signal: AbortSignal.timeout(2000) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.sistema === "codariafood" && String(d.build_id || "") === buildEsperado) return true;
    } catch { }
    await esperar(800);
  }
  return false;
}

function subirServidor(raiz, dados) {
  const filho = spawn(process.execPath, [path.join(raiz, "scripts", "iniciar.mjs")], {
    cwd: raiz, stdio: "ignore", detached: true, windowsHide: true,
    env: { ...process.env, CODARIAFOOD_DATA_DIR: dados },
  });
  filho.unref();
}

function moverEntradas(origem, destino, { preservar = false } = {}) {
  mkdirSync(destino, { recursive: true });
  for (const nome of readdirSync(origem)) {
    if (preservar && PRESERVAR.has(nome)) continue;
    const de = path.join(origem, nome);
    const para = path.join(destino, nome);
    rmSync(para, { recursive: true, force: true });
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

export async function atualizar({ raiz, dados, url, registrar = (m) => registrarEm(dados, m), forcarFalhaAposTroca = false, somentePreparar = false, naoSubir = false, usarPreparada = false }) {
  const status = (estado, detalhe, extra = {}) => gravarStatus(dados, { estado, detalhe, ...extra });
  status("verificando", "Verificando se há versão nova");
  const pendenteInicial = usarPreparada ? lerPendente(raiz) : null;
  const manifesto = pendenteInicial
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
  const anterior = path.join(pasta, "anterior");
  if (!pendenteInicial) rmSync(staging, { recursive: true, force: true });
  mkdirSync(pasta, { recursive: true });

  const entradasStaging = existsSync(staging) ? readdirSync(staging) : [];
  let novaRaiz = entradasStaging.length === 1 && statSync(path.join(staging, entradasStaging[0])).isDirectory() ? path.join(staging, entradasStaging[0]) : staging;
  const stagingPronto = pendenteInicial && existsSync(path.join(novaRaiz, "pacote-pronto.json")) && existsSync(path.join(novaRaiz, "server.js"));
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
  if (String(pacoteNovo.build_id) !== String(manifesto.build_id) || !existsSync(path.join(novaRaiz, "server.js"))) {
    throw new Error("O pacote baixado não é a versão anunciada; nada foi alterado");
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
  if (somentePreparar) {
    status("pronta", operacaoAberta(dados) ? `Atualização ${manifesto.versao} baixada e conferida. Há mesa ou pedido aberto, então ela só entra depois de fechar a operação e reabrir o sistema pelo atalho.` : `Atualização ${manifesto.versao} baixada e conferida. Ela entra sozinha na próxima abertura do sistema pelo atalho.`, { versao_atual: versaoAtual, versao_nova: manifesto.versao });
    registrar(`Atualização ${manifesto.versao} preparada em segundo plano; aplica na próxima abertura, sem interromper a operação.`);
    return { atualizado: false, preparada: true, manifesto };
  }
  if (operacaoAberta(dados)) {
    status("pronta", `Atualização ${manifesto.versao} pronta. Há mesa ou pedido aberto, então ela entra sozinha ao fechar e reabrir o sistema.`, { versao_atual: versaoAtual, versao_nova: manifesto.versao });
    registrar("Atualização adiada: operação aberta. Nunca troca no meio do serviço.");
    return { atualizado: false, preparada: true, aguardandoFechar: true, manifesto };
  }
  status("trocando", "Encerrando o servidor antigo e trocando os arquivos. Os dados do restaurante ficam intactos.", { versao_atual: versaoAtual, versao_nova: manifesto.versao });
  let trocaComecou = false;
  try {
    await encerrarServidorAntigo({ raiz, motivo: "atualizacao pelo sistema", registrar });
    rmSync(anterior, { recursive: true, force: true });
    mkdirSync(anterior, { recursive: true });
    trocaComecou = true;
    moverEntradas(raiz, anterior, { preservar: true });
    moverEntradas(novaRaiz, raiz);
    if (forcarFalhaAposTroca) throw new Error("Falha simulada depois da troca (teste de rollback)");
    registrar("Atualização: arquivos trocados, pasta data e configurações preservadas. Reaplicando as regras de firewall TCP 3100/UDP 3101 e subindo a versão nova.");
    garantirRegrasFirewall({ dados, registrar });
    if (!naoSubir) {
      subirServidor(raiz, dados);
      if (!(await aguardarBuild(String(manifesto.build_id)))) throw new Error("A versão nova não respondeu com o build esperado");
    }
  } catch (erro) {
    const motivo = motivoSimples(erro);
    registrar(`Atualização falhou (${erro.message}). Motivo mostrado ao dono: ${motivo}`);
    let voltou = false;
    if (trocaComecou) {
      status("voltando", "A versão nova não subiu. Voltando para a anterior, sem perder dados.", { versao_atual: versaoAtual, versao_nova: manifesto.versao });
      try { await encerrarServidorAntigo({ raiz, motivo: "rollback da atualizacao", registrar }); } catch { }
      for (const nome of readdirSync(raiz)) {
        if (!PRESERVAR.has(nome)) rmSync(path.join(raiz, nome), { recursive: true, force: true });
      }
      moverEntradas(anterior, raiz);
      if (!naoSubir) { subirServidor(raiz, dados); voltou = buildAtual ? await aguardarBuild(buildAtual, 60000) : false; }
    } else if (!naoSubir) {
      // Falhou antes de trocar (ex.: nao encerrou o servidor antigo): a
      // instalacao esta intacta. So sobe de novo se ninguem respondeu,
      // para nao duplicar supervisor com o servidor antigo ainda no ar.
      voltou = buildAtual ? await aguardarBuild(buildAtual, 5000) : false;
      if (!voltou) {
        subirServidor(raiz, dados);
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
  status("concluida", `Atualizado para a versão ${manifesto.versao}`, { versao_atual: manifesto.versao, build_id: manifesto.build_id });
  registrar(`Atualização concluída: CodariaFood ${manifesto.versao} respondendo. Versão anterior guardada em .atualizacao/anterior para emergência.`);
  return { atualizado: true, manifesto };
}


export async function prepararAtualizacao(opcoes) {
  return atualizar({ ...opcoes, somentePreparar: true });
}

export async function aplicarPendenteNaAbertura({ raiz, dados, url, registrar = (m) => registrarEm(dados, m) }) {
  const pendente = lerPendente(raiz);
  if (!pendente) return { atualizado: false };
  if (Number(pendente.tentativas || 0) >= 3) {
    registrar(`Atualização ${pendente.versao} já falhou ${pendente.tentativas} vezes; não tento sozinho de novo nesta versão. O dono pode tocar em Atualizar agora.`);
    return { atualizado: false, tentativasEsgotadas: true };
  }
  if (operacaoAberta(dados)) {
    registrar("Atualização pronta aguardando: há mesa ou pedido aberto da operação anterior; não troco no meio do serviço.");
    return { atualizado: false, aguardandoFechar: true };
  }
  registrar(`Aplicando atualização preparada ${pendente.versao} antes de começar a operar.`);
  return atualizar({ raiz, dados, url, registrar, naoSubir: true, usarPreparada: true });
}

const executadoDireto = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  const raiz = path.resolve(arg("--raiz") || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const dados = path.resolve(arg("--dados") || process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data"));
  const url = arg("--url") || manifestoUrl(raiz, dados);
  const tarefa = process.argv.includes("--preparar")
    ? prepararAtualizacao({ raiz, dados, url })
    : process.argv.includes("--aplicar-pendente")
      ? aplicarPendenteNaAbertura({ raiz, dados, url })
      : atualizar({ raiz, dados, url });
  tarefa.catch((erro) => {
    registrarEm(dados, `ERRO na atualização: ${erro.message}`);
    const statusArquivo = path.join(dados, "atualizacao-status.json");
    let jaGravado = false;
    try { jaGravado = JSON.parse(readFileSync(statusArquivo, "utf8")).estado === "erro"; } catch { }
    if (!jaGravado && !process.argv.includes("--preparar")) gravarStatus(dados, { estado: "erro", detalhe: motivoSimples(erro), detalhe_tecnico: erro.message });
    process.exit(1);
  });
}
