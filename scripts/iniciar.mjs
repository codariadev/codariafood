import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { iniciarAnuncioCaixa } from "./descoberta.mjs";


const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const servidorPronto = path.join(raiz, "server.js");
let pacotePronto = existsSync(servidorPronto) && existsSync(path.join(raiz, "pacote-pronto.json"));
const pastaDados = process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data");
const porta = (() => { const valor = Number(process.env.CODARIAFOOD_PORTA || 3100); return Number.isInteger(valor) && valor > 0 && valor < 65536 ? valor : 3100; })();
mkdirSync(pastaDados, { recursive: true });
const arquivoLog = path.join(pastaDados, "codariafood.log");

function registrar(mensagem) {
  const linha = `[${new Date().toISOString()}] ${String(mensagem).replace(/\s+$/u, "")}\n`;
  try { appendFileSync(arquivoLog, linha); } catch { }
  process.stdout.write(linha);
}

const arquivoChave = path.join(pastaDados, ".chave-sessao");
let chaveSessao = process.env.SESSION_SECRET || "";
if (!chaveSessao) {
  if (existsSync(arquivoChave)) chaveSessao = readFileSync(arquivoChave, "utf8").trim();
  if (!chaveSessao) {
    chaveSessao = randomBytes(32).toString("hex");
    writeFileSync(arquivoChave, chaveSessao, { mode: 0o600 });
  }
}

const arquivoId = path.join(pastaDados, ".id-caixa");
let idCaixa = existsSync(arquivoId) ? readFileSync(arquivoId, "utf8").trim() : "";
if (!idCaixa) {
  idCaixa = randomUUID();
  writeFileSync(arquivoId, idCaixa, { mode: 0o600 });
}

let versao = "";
let buildId = process.env.CODARIAFOOD_BUILD_ID || "";
try { versao = JSON.parse(readFileSync(path.join(raiz, "package.json"), "utf8")).version || ""; } catch { }
try {
  const pacoteProntoDados = JSON.parse(readFileSync(path.join(raiz, "pacote-pronto.json"), "utf8"));
  versao = String(pacoteProntoDados.versao || versao);
  buildId = String(pacoteProntoDados.build_id || buildId);
} catch { }
if (!buildId) buildId = "desenvolvimento";

// Instancia unica ANTES de qualquer troca de arquivo: se outro CodariaFood
// ja responde na 3100 (servico + atalho), este iniciador sai sem tocar em
// nada. Aplicar a pendente com o servidor vivo trocava arquivo debaixo
// dele e o supervisor reiniciava o filho no meio da troca (loop).
try {
  const resposta = await fetch(`http://127.0.0.1:${porta}/api/login`, { signal: AbortSignal.timeout(1500) });
  const dados = await resposta.json().catch(() => ({}));
  if (resposta.ok && (dados.sistema === "codariafood" || "nome_estabelecimento" in dados)) {
    registrar(`Ja ha um CodariaFood respondendo na porta ${porta} (build ${dados.build_id || "sem identificacao"}); este iniciador sai sem disputar a porta e sem trocar arquivos. Atualizacao preparada aplica no Atualizar agora ou ao encerrar e reabrir pelo atalho.`);
    process.exit(0);
  }
} catch { }

// Atualização silenciosa: se há versão preparada, aplica antes de operar,
// mesmo com mesa/pedido guardado aberto no banco (servidor desligado e o
// momento seguro; dados ficam na pasta data). Se falhar, o atualizador
// volta sozinho para a anterior e seguimos abrindo.
function prepararAtualizador() {
  const pastaAtualizador = path.join(pastaDados, "atualizacoes");
  mkdirSync(pastaAtualizador, { recursive: true });
  for (const arquivo of ["atualizar-sistema.mjs", "encerrar-servidor-antigo.mjs", "firewall.mjs"]) {
    const origem = path.join(raiz, "scripts", arquivo);
    const destinoArquivo = path.join(pastaAtualizador, arquivo);
    if (existsSync(origem)) {
      try {
        const conteudo = readFileSync(origem, "utf8");
        const integro = arquivo === "atualizar-sistema.mjs" ? conteudo.includes("--rollback-journal") : conteudo.length > 500;
        if (integro || !existsSync(destinoArquivo)) cpSync(origem, destinoArquivo);
      } catch { }
    }
  }
  return pastaAtualizador;
}

function rodarAtualizador(argumentos, timeout = 180000) {
  const pastaAtualizador = prepararAtualizador();
  const atualizador = path.join(pastaAtualizador, "atualizar-sistema.mjs");
  if (!existsSync(atualizador)) return { status: 1 };
  return spawnSync(process.execPath, [atualizador, ...argumentos, "--raiz", raiz, "--dados", pastaDados], { cwd: pastaAtualizador, stdio: "inherit", windowsHide: true, timeout, env: { ...process.env, CODARIAFOOD_ATUALIZACAO_NA_ABERTURA: "1", CODARIAFOOD_PORTA: String(porta) } });
}

function lerJournalAbertura() {
  try { return JSON.parse(readFileSync(path.join(raiz, ".atualizacao", "journal.json"), "utf8")); } catch { return null; }
}

function recarregarVersao() {
  try {
    const dadosPacote = JSON.parse(readFileSync(path.join(raiz, "pacote-pronto.json"), "utf8"));
    versao = String(dadosPacote.versao || versao);
    buildId = String(dadosPacote.build_id || buildId);
  } catch { }
}

if (existsSync(path.join(raiz, ".atualizacao", "journal.json"))) {
  try {
    const journalAntes = lerJournalAbertura();
    if (journalAntes && !["concluida", "revertida"].includes(journalAntes.fase)) {
      registrar(`Journal de atualização encontrado na abertura (fase ${journalAntes.fase}); conferindo se a raiz está completa antes de operar.`);
      rodarAtualizador(["--recuperar"], 120000);
      pacotePronto = existsSync(servidorPronto) && existsSync(path.join(raiz, "pacote-pronto.json"));
      recarregarVersao();
    }
  } catch (erro) {
    registrar(`Recuperação de atualização ignorada nesta abertura: ${erro.message}`);
  }
}

if (pacotePronto && existsSync(path.join(raiz, ".atualizacao", "pendente.json"))) {
  try {
    registrar("Atualização preparada encontrada; aplicando antes de começar a operar.");
    const resultado = rodarAtualizador(["--aplicar-pendente"]);
    if (resultado.status !== 0) registrar("Atualização não aplicada agora; seguindo na versão atual e tentando de novo na próxima abertura.");
    pacotePronto = existsSync(servidorPronto) && existsSync(path.join(raiz, "pacote-pronto.json"));
    try {
      const dadosPacote = JSON.parse(readFileSync(path.join(raiz, "pacote-pronto.json"), "utf8"));
      versao = String(dadosPacote.versao || versao);
      buildId = String(dadosPacote.build_id || buildId);
    } catch { }
  } catch (erro) {
    registrar(`Atualização silenciosa ignorada nesta abertura: ${erro.message}`);
  }
}

function agendarAtualizacaoSemBaixar() {
  if (!pacotePronto) return;
  try {
    const pastaAtualizador = prepararAtualizador();
    const filho = spawn(process.execPath, [path.join(pastaAtualizador, "atualizar-sistema.mjs"), "--agendar", "--raiz", raiz, "--dados", pastaDados], { cwd: pastaAtualizador, stdio: "ignore", detached: true, windowsHide: true, env: { ...process.env, CODARIAFOOD_PORTA: String(porta) } });
    filho.unref();
  } catch { }
}

registrar(`Iniciando CodariaFood${versao ? ` ${versao}` : ""} build ${buildId} em ${raiz}. Log: ${arquivoLog}`);
const comando = pacotePronto
  ? [servidorPronto]
  : [createRequire(import.meta.url).resolve("next/dist/bin/next"), "start", "-H", "0.0.0.0", "-p", String(porta)];
let filho = null;
let encerrando = false;
let reinicios = [];
let journalHealth = lerJournalAbertura();
if (!journalHealth || journalHealth.fase !== "aguardando-health") journalHealth = null;
let healthConfirmado = !journalHealth;
let quedasAntesDoHealth = 0;
let rollbackEmCurso = false;
const prazoHealthMs = Number(process.env.CODARIAFOOD_HEALTH_PRAZO_MS || 60000);
let vigiaHealth = null;

function voltarParaAnterior(motivo) {
  if (rollbackEmCurso || healthConfirmado) return;
  rollbackEmCurso = true;
  registrar(`Versão nova não confirmou health (${motivo}); voltando para a anterior sem perder dados.`);
  encerrando = true;
  if (vigiaHealth) clearTimeout(vigiaHealth);
  const filhoAtual = filho;
  const concluir = () => {
    try {
      const resultado = rodarAtualizador(["--rollback-journal", "--motivo", motivo], 120000);
      if (resultado.status !== 0) registrar("Rollback pelo journal falhou; veja o log e a pasta .atualizacao.");
    } catch (erro) {
      registrar(`Rollback pelo journal falhou: ${erro.message}`);
    }
    journalHealth = null;
    healthConfirmado = true;
    rollbackEmCurso = false;
    encerrando = false;
    reinicios = [];
    recarregarVersao();
    registrar(`Subindo a versão anterior restaurada (build ${buildId}).`);
    subirFilho();
  };
  if (filhoAtual && !filhoAtual.killed && filhoAtual.exitCode === null) {
    let concluido = false;
    const umaVez = () => { if (!concluido) { concluido = true; concluir(); } };
    filhoAtual.once("exit", umaVez);
    try { filhoAtual.kill(); } catch { }
    setTimeout(umaVez, 3000).unref?.();
  } else {
    concluir();
  }
}

if (journalHealth) {
  registrar(`Aguardando health da versão nova (build ${journalHealth.para_build}) por até ${Math.round(prazoHealthMs / 1000)}s; se não responder, volto para a anterior.`);
  vigiaHealth = setTimeout(() => voltarParaAnterior("prazo de health esgotado"), prazoHealthMs);
  vigiaHealth.unref?.();
}
function subirFilho() {
  filho = spawn(process.execPath, comando, {
    cwd: raiz,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, SESSION_SECRET: chaveSessao, PORT: String(porta), CODARIAFOOD_PORTA: String(porta), HOSTNAME: "0.0.0.0", CODARIAFOOD_DATA_DIR: pastaDados, CODARIAFOOD_BUILD_ID: buildId, CODARIAFOOD_VERSAO: versao, CODARIAFOOD_SUPERVISOR_PID: String(process.pid) },
  });
  for (const fluxo of [filho.stdout, filho.stderr]) {
    fluxo.setEncoding("utf8");
    let resto = "";
    fluxo.on("data", (trecho) => {
      resto += trecho;
      const linhas = resto.split(/\r?\n/u);
      resto = linhas.pop() || "";
      for (const linha of linhas) if (linha.trim()) registrar(linha);
    });
    fluxo.on("end", () => { if (resto.trim()) registrar(resto); });
  }
  filho.on("error", (erro) => {
    registrar(`ERRO ao iniciar o servidor: ${erro.stack || erro.message}`);
  });
  filho.on("exit", (codigo, sinal) => {
    registrar(`Servidor encerrou (codigo ${codigo ?? "sem codigo"}${sinal ? `, sinal ${sinal}` : ""}).`);
    if (encerrando) return;
    if (!healthConfirmado && journalHealth) {
      quedasAntesDoHealth++;
      if (quedasAntesDoHealth >= 2) {
        voltarParaAnterior(`servidor novo caiu ${quedasAntesDoHealth} vezes antes do health`);
        return;
      }
    }
    const agoraMs = Date.now();
    reinicios = reinicios.filter((t) => agoraMs - t < 5 * 60 * 1000);
    reinicios.push(agoraMs);
    if (reinicios.length > 10) {
      registrar("Servidor caiu muitas vezes seguidas; parando de reiniciar para nao entrar em loop. Veja este log e abra o CodariaFood de novo pelo atalho.");
      process.exit(codigo && codigo !== 0 ? codigo : 1);
    }
    const esperaMs = Math.min(15000, 1000 * reinicios.length);
    registrar(`Reiniciando o servidor sozinho em ${Math.round(esperaMs / 1000)}s (tentativa ${reinicios.length}); dados e operacao ficam guardados.`);
    setTimeout(() => { if (!encerrando) subirFilho(); }, esperaMs);
  });
}
subirFilho();

let anuncio = null;
async function conferirServidor() {
  try {
    const resposta = await fetch(`http://127.0.0.1:${porta}/api/login`, { signal: AbortSignal.timeout(1500) });
    if (!resposta.ok) return false;
    const dados = await resposta.json().catch(() => ({}));
    if (!healthConfirmado && journalHealth && dados.sistema === "codariafood" && String(dados.build_id || "") === String(journalHealth.para_build || "")) {
      healthConfirmado = true;
      if (vigiaHealth) clearTimeout(vigiaHealth);
      registrar(`Health da versão nova confirmado (build ${dados.build_id}).`);
      try { rodarAtualizador(["--confirmar-health"], 30000); } catch { }
      journalHealth = null;
    }
    if (!anuncio) {
      registrar(`Servidor respondendo em http://localhost:${porta} (build no ar: ${dados.build_id || "sem identificacao"}).`);
      anuncio = iniciarAnuncioCaixa({ id: idCaixa, nome: dados.nome_estabelecimento || "CodariaFood", porta, versao, registrar });
      setTimeout(() => {
        try {
          const pastaAtualizador = prepararAtualizador();
          const firewall = spawn(process.execPath, [path.join(pastaAtualizador, "firewall.mjs"), "--dados", pastaDados], { cwd: pastaAtualizador, stdio: "ignore", detached: true, windowsHide: true, env: process.env });
          firewall.unref();
        } catch { }
      }, 500).unref?.();
      agendarAtualizacaoSemBaixar();
      setInterval(agendarAtualizacaoSemBaixar, 6 * 60 * 60 * 1000).unref?.();
    } else {
      anuncio.atualizarNome(dados.nome_estabelecimento || "CodariaFood");
    }
    return true;
  } catch {
    return false;
  }
}
const espera = setInterval(conferirServidor, 1000);
const nomes = setInterval(conferirServidor, 30000);
conferirServidor();

const arquivoEncerrar = path.join(pastaDados, ".encerrar-solicitado");
rmSync(arquivoEncerrar, { force: true });
const vigiaEncerrar = setInterval(() => {
  if (!existsSync(arquivoEncerrar)) return;
  rmSync(arquivoEncerrar, { force: true });
  registrar("Encerramento solicitado pelo botao Encerrar; fechando servidor e supervisor.");
  encerrando = true;
  clearInterval(vigiaEncerrar);
  clearInterval(espera);
  clearInterval(nomes);
  anuncio?.fechar();
  if (filho && !filho.killed) {
    filho.once("exit", () => process.exit(0));
    filho.kill();
    setTimeout(() => process.exit(0), 3000).unref?.();
  } else {
    process.exit(0);
  }
}, 500);

for (const sinal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sinal, () => {
    encerrando = true;
    clearInterval(espera);
    clearInterval(nomes);
    anuncio?.fechar();
    filho?.kill(sinal);
    setTimeout(() => process.exit(0), 3000).unref?.();
  });
}
