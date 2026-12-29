import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORTA = (() => { const porta = Number(process.env.CODARIAFOOD_PORTA || 3100); return Number.isInteger(porta) && porta > 0 && porta < 65536 ? porta : 3100; })();

function limparTexto(valor) {
  return String(valor || "")
    .replace(/(SESSION_SECRET|CODARIAFOOD_SINCRONIA_CHAVE|Authorization|Bearer)\s*[:=]?\s*\S+/gi, "$1 [oculto]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);
}

function registrarPadrao(raiz, mensagem) {
  const pastaDados = process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data");
  const linha = `[${new Date().toISOString()}] ${mensagem}\n`;
  try {
    mkdirSync(pastaDados, { recursive: true });
    appendFileSync(path.join(pastaDados, "codariafood.log"), linha);
  } catch { }
  process.stdout.write(linha);
}

async function consultarServidor() {
  try {
    const resposta = await fetch(`http://127.0.0.1:${PORTA}/api/login`, {
      signal: AbortSignal.timeout(1500),
    });
    const dados = await resposta.json().catch(() => ({}));
    const ehFood = Boolean(
      dados?.sistema === "codariafood" ||
      Object.prototype.hasOwnProperty.call(dados || {}, "nome_estabelecimento") ||
      Object.prototype.hasOwnProperty.call(dados || {}, "mostrar_pins_padrao") ||
      Object.prototype.hasOwnProperty.call(dados || {}, "modo_demo"),
    );
    return { respondendo: resposta.ok, ehFood, dados };
  } catch {
    return { respondendo: false, ehFood: false, dados: {} };
  }
}

function processosWindows() {
  const comando = [
    "$ErrorActionPreference='SilentlyContinue'",
    ...(process.env.CODARIAFOOD_ATUALIZACAO_NA_ABERTURA ? [] : ["try { Stop-ScheduledTask -TaskName 'CodariaFood' -ErrorAction SilentlyContinue } catch {}"]),
    "$ouvintes=@(Get-NetTCPConnection -LocalPort " + PORTA + " -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)",
    "$processos=@(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(node|next)(\\.exe)?$' -or $_.CommandLine -match 'codariafood|scripts[\\\\/]iniciar\\.mjs|server\\.js' } | ForEach-Object { [pscustomobject]@{ pid=[int]$_.ProcessId; ppid=[int]$_.ParentProcessId; nome=[string]$_.Name; comando=[string]$_.CommandLine; ouvinte=($ouvintes -contains $_.ProcessId) } })",
    "if ($processos.Count -eq 0) { '[]' } else { $processos | ConvertTo-Json -Compress }",
  ].join("; ");
  const resultado = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", comando], {
    encoding: "utf8",
    windowsHide: true,
    timeout: 20000,
  });
  if (resultado.error || resultado.status !== 0) return [];
  try {
    const dados = JSON.parse(String(resultado.stdout || "[]").trim() || "[]");
    return Array.isArray(dados) ? dados : [dados];
  } catch {
    return [];
  }
}

function processosLinux() {
  if (!process.env.CODARIAFOOD_ATUALIZACAO_NA_ABERTURA) { try { spawnSync("systemctl", ["--user", "stop", "codariafood.service"], { stdio: "ignore", timeout: 10000 }); } catch { } }
  const ouvintes = new Set();
  const ss = spawnSync("ss", ["-ltnp", `sport = :${PORTA}`], { encoding: "utf8", timeout: 10000 });
  for (const trecho of String(ss.stdout || "").matchAll(/pid=(\d+)/g)) ouvintes.add(Number(trecho[1]));
  if (!ouvintes.size) {
    const lsof = spawnSync("lsof", [`-tiTCP:${PORTA}`, "-sTCP:LISTEN"], { encoding: "utf8", timeout: 10000 });
    for (const linha of String(lsof.stdout || "").split(/\s+/)) {
      const pid = Number(linha);
      if (pid) ouvintes.add(pid);
    }
  }
  const ps = spawnSync("ps", ["-eo", "pid=,ppid=,args="], { encoding: "utf8", timeout: 10000 });
  const processos = [];
  for (const linha of String(ps.stdout || "").split(/\r?\n/)) {
    const achado = linha.match(/^\s*(\d+)\s+(\d+)\s+(.+)$/);
    if (!achado) continue;
    const pid = Number(achado[1]);
    processos.push({ pid, ppid: Number(achado[2]), nome: "", comando: achado[3], ouvinte: ouvintes.has(pid) });
  }
  return processos;
}

function listarProcessos() {
  return process.platform === "win32" ? processosWindows() : processosLinux();
}

function ehServidorFood(processo, raiz, servidorEhFood, ancestrais = new Set()) {
  if (!processo?.pid || processo.pid === process.pid) return false;
  // Na abertura, o supervisor (iniciar.mjs) chamou o atualizador e precisa
  // continuar vivo para subir o servidor depois da troca: ancestrais ficam.
  // No botao "Atualizar agora", o atualizador e filho do servidor; excluir
  // ancestrais excluiria justamente o servidor e o supervisor a encerrar,
  // e a atualizacao adiava para sempre sem identificar o processo.
  if (process.env.CODARIAFOOD_ATUALIZACAO_NA_ABERTURA && ancestrais.has(processo.pid)) return false;
  const comando = String(processo.comando || "").replace(/\\/g, "/").toLowerCase();
  const nome = String(processo.nome || "").toLowerCase();
  if (/encerrar-servidor-antigo\.mjs|instalar-windows\.ps1|atualizar-windows\.ps1|scripts\/abrir\.mjs/.test(comando)) return false;
  if (/^(powershell|pwsh|cmd|bash|sh|ps|taskkill|wscript)(\.exe)?$/.test(nome)) return false;

  const primeiroToken = comando.trim().split(/\s+/)[0] || "";
  const executavel = primeiroToken.split("/").pop() || "";
  const ehNodeOuNext = /^(node|next|next-server)(\.exe)?$/.test(nome) || /^(node|next|next-server)(\.exe)?$/.test(executavel);
  if (!ehNodeOuNext) return false;

  const raizNormalizada = String(raiz || "").replace(/\\/g, "/").toLowerCase();
  if (comando.includes("scripts/iniciar.mjs") && ((raizNormalizada && comando.includes(raizNormalizada)) || comando.includes("codariafood"))) return true;
  if (comando.includes("codariafood") && (comando.includes("server.js") || comando.includes("next") || comando.includes("iniciar.mjs"))) return true;
  if (raizNormalizada && comando.includes(raizNormalizada) && (comando.includes("server.js") || comando.includes("next"))) return true;
  if ((comando.includes("next start") || comando.includes("next-server") || comando.includes("next/dist/bin/next")) && new RegExp(`(?:-p|--port)[ =]?${PORTA}\\b`).test(comando)) return true;
  if (processo.ouvinte && servidorEhFood) return true;
  return false;
}

function ancestraisDoProcessoAtual(processos) {
  const porPid = new Map(processos.map((processo) => [processo.pid, processo]));
  const ancestrais = new Set([process.pid]);
  let atual = porPid.get(process.pid);
  while (atual?.ppid && !ancestrais.has(atual.ppid)) {
    ancestrais.add(atual.ppid);
    atual = porPid.get(atual.ppid);
  }
  return ancestrais;
}

function descendentes(processos, raizes) {
  const porPai = new Map();
  for (const processo of processos) {
    if (!porPai.has(processo.ppid)) porPai.set(processo.ppid, []);
    porPai.get(processo.ppid).push(processo);
  }
  const resultado = [];
  const vistos = new Set();
  const visitar = (processo) => {
    if (!processo || vistos.has(processo.pid)) return;
    vistos.add(processo.pid);
    for (const filho of porPai.get(processo.pid) || []) visitar(filho);
    resultado.push(processo);
  };
  for (const raiz of raizes) visitar(raiz);
  return resultado;
}

function ehSupervisor(processo) {
  return String(processo.comando || "").replace(/\\/g, "/").toLowerCase().includes("scripts/iniciar.mjs");
}

async function matarProcessos(processos, ancestrais = new Set()) {
  // Supervisor primeiro: se o servidor cair antes, ele reinicia o codigo
  // velho no meio da troca. Ancestral do atualizador morre sem /T, para a
  // arvore nao levar o proprio atualizador junto.
  const ordenados = [...processos].sort((a, b) => Number(ehSupervisor(b)) - Number(ehSupervisor(a)));
  if (process.platform === "win32") {
    const ids = new Set(ordenados.map((p) => p.pid));
    for (const processo of ordenados) {
      const ehRaiz = !ids.has(processo.ppid);
      if (!ehRaiz && !ancestrais.has(processo.pid)) continue;
      const args = ancestrais.has(processo.pid)
        ? ["/PID", String(processo.pid), "/F"]
        : ["/PID", String(processo.pid), "/T", "/F"];
      spawnSync("taskkill.exe", args, { stdio: "ignore", windowsHide: true, timeout: 15000 });
    }
    return;
  }
  for (const sinal of ["SIGTERM", "SIGKILL"]) {
    for (const processo of ordenados) {
      try { process.kill(processo.pid, sinal); } catch { }
    }
    if (sinal === "SIGTERM") await esperar(1200);
  }
}

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function encerrarServidorAntigo({ raiz, motivo = "atualizacao", registrar } = {}) {
  const raizResolvida = path.resolve(raiz || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  const log = registrar || ((mensagem) => registrarPadrao(raizResolvida, mensagem));
  log(`Encerramento forcado de servidor antigo do CodariaFood iniciado (${motivo}).`);

  let ultimoErro = "";
  for (let tentativa = 1; tentativa <= 4; tentativa++) {
    const servidor = await consultarServidor();
    const processos = listarProcessos();
    const ancestrais = ancestraisDoProcessoAtual(processos);
    let candidatos = processos.filter((processo) => ehServidorFood(processo, raizResolvida, servidor.ehFood, ancestrais));
    if (!candidatos.length && servidor.ehFood) {
      // Sem administrador, a linha de comando de processo de outro dono
      // pode vir vazia. Quem ouve na 3100 e responde como CodariaFood e
      // o servidor antigo, mesmo sem linha de comando visivel.
      candidatos = processos.filter((processo) => processo.ouvinte && processo.pid !== process.pid
        && !(process.env.CODARIAFOOD_ATUALIZACAO_NA_ABERTURA && ancestrais.has(processo.pid)));
    }
    if (candidatos.length) {
      const porPid = new Map(processos.map((processo) => [processo.pid, processo]));
      const idsCandidatos = new Set(candidatos.map((processo) => processo.pid));
      for (const candidato of [...candidatos]) {
        let pai = porPid.get(candidato.ppid);
        while (pai && !idsCandidatos.has(pai.pid)) {
          const comandoPai = String(pai.comando || "").replace(/\\/g, "/").toLowerCase();
          if (!comandoPai.includes("scripts/iniciar.mjs")) break;
          if (process.env.CODARIAFOOD_ATUALIZACAO_NA_ABERTURA && ancestrais.has(pai.pid)) break;
          candidatos.push(pai);
          idsCandidatos.add(pai.pid);
          pai = porPid.get(pai.ppid);
        }
      }
    }
    const ouvintes = processos.filter((processo) => processo.ouvinte);

    if (!candidatos.length) {
      if (!servidor.respondendo && !ouvintes.length) {
        log(`Nenhum servidor antigo do CodariaFood estava de pe; porta ${PORTA} livre.`);
        return { encerrados: [], portaLivre: true };
      }
      if (servidor.respondendo && !servidor.ehFood) {
        ultimoErro = `A porta ${PORTA} esta ocupada por outro programa, nao pelo CodariaFood. Feche esse programa ou libere a porta e rode de novo.`;
      } else if (servidor.ehFood) {
        ultimoErro = `O CodariaFood antigo responde na porta ${PORTA}, mas nao consegui identificar o processo para encerrar. Rode como administrador e tente de novo.`;
      } else {
        ultimoErro = `A porta ${PORTA} continua ocupada e nao consegui confirmar que e o CodariaFood. Rode como administrador e tente de novo.`;
      }
      log(`ERRO: ${ultimoErro}`);
      throw new Error(ultimoErro);
    }

    const descendentesDeMim = new Set(descendentes(processos, processos.filter((p) => p.pid === process.pid)).map((p) => p.pid));
    const arvore = descendentes(processos, candidatos).filter((p) => p.pid !== process.pid && !descendentesDeMim.has(p.pid));
    for (const processo of arvore) {
      log(`Encerrando forcadamente processo antigo do CodariaFood: PID ${processo.pid}${processo.comando ? ` - ${limparTexto(processo.comando)}` : ""}`);
    }
    await matarProcessos(arvore, ancestrais);
    await esperar(900);

    const depois = await consultarServidor();
    const processosDepois = listarProcessos();
    const restantes = processosDepois.filter((processo) => ehServidorFood(processo, raizResolvida, depois.ehFood, ancestraisDoProcessoAtual(processosDepois)));
    if (!depois.respondendo && !restantes.length) {
      log(`Servidor antigo encerrado forcadamente (${arvore.length} processo(s)); porta ${PORTA} livre.`);
      return { encerrados: arvore.map((p) => p.pid), portaLivre: true };
    }
    ultimoErro = `Ainda ha servidor antigo do CodariaFood de pe apos a tentativa ${tentativa}.`;
    log(`${ultimoErro} Tentando encerrar de novo.`);
    await esperar(700);
  }

  const mensagem = `${ultimoErro} Rode o instalador/atualizador como administrador; a atualizacao nao continua com codigo velho no ar.`;
  log(`ERRO: ${mensagem}`);
  throw new Error(mensagem);
}

const executadoDireto = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  const indiceRaiz = process.argv.indexOf("--raiz");
  const indiceMotivo = process.argv.indexOf("--motivo");
  const raiz = indiceRaiz >= 0 ? process.argv[indiceRaiz + 1] : undefined;
  const motivo = indiceMotivo >= 0 ? process.argv[indiceMotivo + 1] : "atualizacao";
  encerrarServidorAntigo({ raiz, motivo }).catch((erro) => {
    console.error(erro instanceof Error ? erro.message : String(erro));
    process.exit(1);
  });
}
