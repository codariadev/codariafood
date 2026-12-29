import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { iniciarAnuncioCaixa } from "./descoberta.mjs";
import { garantirRegrasFirewall } from "./firewall.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const servidorPronto = path.join(raiz, "server.js");
const pacotePronto = existsSync(servidorPronto) && existsSync(path.join(raiz, "pacote-pronto.json"));
const pastaDados = process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data");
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
  const resposta = await fetch("http://127.0.0.1:3100/api/login", { signal: AbortSignal.timeout(1500) });
  const dados = await resposta.json().catch(() => ({}));
  if (resposta.ok && (dados.sistema === "codariafood" || "nome_estabelecimento" in dados)) {
    registrar(`Ja ha um CodariaFood respondendo na porta 3100 (build ${dados.build_id || "sem identificacao"}); este iniciador sai sem disputar a porta e sem trocar arquivos. Atualizacao preparada aplica no Atualizar agora ou ao encerrar e reabrir pelo atalho.`);
    process.exit(0);
  }
} catch { }

// Atualização silenciosa: se há versão preparada, aplica antes de operar,
// mesmo com mesa/pedido guardado aberto no banco (servidor desligado e o
// momento seguro; dados ficam na pasta data). Se falhar, o atualizador
// volta sozinho para a anterior e seguimos abrindo.
if (pacotePronto && existsSync(path.join(raiz, ".atualizacao", "pendente.json"))) {
  try {
    const pastaAtualizador = path.join(pastaDados, "atualizacoes");
    mkdirSync(pastaAtualizador, { recursive: true });
    for (const arquivo of ["atualizar-sistema.mjs", "encerrar-servidor-antigo.mjs", "firewall.mjs"]) {
      cpSync(path.join(raiz, "scripts", arquivo), path.join(pastaAtualizador, arquivo));
    }
    registrar("Atualização preparada encontrada; aplicando antes de começar a operar.");
    const resultado = spawnSync(process.execPath, [path.join(pastaAtualizador, "atualizar-sistema.mjs"), "--aplicar-pendente", "--raiz", raiz, "--dados", pastaDados], { cwd: pastaAtualizador, stdio: "inherit", windowsHide: true, timeout: 180000, env: { ...process.env, CODARIAFOOD_ATUALIZACAO_NA_ABERTURA: "1" } });
    if (resultado.status !== 0) registrar("Atualização não aplicada agora; seguindo na versão atual e tentando de novo na próxima abertura.");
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
    const pastaAtualizador = path.join(pastaDados, "atualizacoes");
    mkdirSync(pastaAtualizador, { recursive: true });
    for (const arquivo of ["atualizar-sistema.mjs", "encerrar-servidor-antigo.mjs", "firewall.mjs"]) {
      cpSync(path.join(raiz, "scripts", arquivo), path.join(pastaAtualizador, arquivo));
    }
    const filho = spawn(process.execPath, [path.join(pastaAtualizador, "atualizar-sistema.mjs"), "--agendar", "--raiz", raiz, "--dados", pastaDados], { cwd: pastaAtualizador, stdio: "ignore", detached: true, windowsHide: true, env: process.env });
    filho.unref();
  } catch { }
}

registrar(`Iniciando CodariaFood${versao ? ` ${versao}` : ""} build ${buildId} em ${raiz}. Log: ${arquivoLog}`);
const comando = pacotePronto
  ? [servidorPronto]
  : [createRequire(import.meta.url).resolve("next/dist/bin/next"), "start", "-H", "0.0.0.0", "-p", "3100"];
let filho = null;
let encerrando = false;
let reinicios = [];
function subirFilho() {
  filho = spawn(process.execPath, comando, {
    cwd: raiz,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, SESSION_SECRET: chaveSessao, PORT: "3100", HOSTNAME: "0.0.0.0", CODARIAFOOD_DATA_DIR: pastaDados, CODARIAFOOD_BUILD_ID: buildId, CODARIAFOOD_VERSAO: versao, CODARIAFOOD_SUPERVISOR_PID: String(process.pid) },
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
    const resposta = await fetch("http://127.0.0.1:3100/api/login", { signal: AbortSignal.timeout(1500) });
    if (!resposta.ok) return false;
    const dados = await resposta.json().catch(() => ({}));
    if (!anuncio) {
      registrar(`Servidor respondendo em http://localhost:3100 (build no ar: ${dados.build_id || "sem identificacao"}).`);
      anuncio = iniciarAnuncioCaixa({ id: idCaixa, nome: dados.nome_estabelecimento || "CodariaFood", porta: 3100, versao, registrar });
      setTimeout(() => garantirRegrasFirewall({ dados: pastaDados, registrar }), 500).unref?.();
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
