import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encerrarServidorAntigo } from "./encerrar-servidor-antigo.mjs";
import { lerPendente, operacaoAberta } from "./atualizar-sistema.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.CODARIAFOOD_URL || "http://localhost:3100";
const telaCheia = process.argv.includes("--tela-cheia");
const pastaDados = process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data");
const arquivoLog = path.join(pastaDados, "codariafood.log");

function registrar(mensagem) {
  const linha = `[${new Date().toISOString()}] ${mensagem}\n`;
  try {
    mkdirSync(pastaDados, { recursive: true });
    appendFileSync(arquivoLog, linha);
  } catch { }
  process.stdout.write(linha);
}

function buildEsperado() {
  try {
    const pacote = JSON.parse(readFileSync(path.join(raiz, "pacote-pronto.json"), "utf8"));
    return String(pacote.build_id || "");
  } catch {
    return "";
  }
}

function tentar(comando, args) {
  return new Promise((resolve) => {
    const filho = spawn(comando, args, { stdio: "ignore", detached: true, windowsHide: true });
    filho.on("error", () => resolve(false));
    filho.on("spawn", () => { filho.unref(); resolve(true); });
  });
}

async function consultarServidor() {
  try {
    const resposta = await fetch(`${url}/api/login`, { signal: AbortSignal.timeout(1500) });
    const dados = await resposta.json().catch(() => ({}));
    return { respondendo: resposta.ok, dados };
  } catch {
    return { respondendo: false, dados: {} };
  }
}

async function servidorCorreto() {
  const servidor = await consultarServidor();
  if (!servidor.respondendo) return false;
  const esperado = buildEsperado();
  if (!esperado) return true;
  return String(servidor.dados.build_id || "") === esperado;
}

async function garantirServidor() {
  // Fechar o navegador nao fecha o servidor (tarefa agendada/supervisor).
  // Sem isto, "fechar e abrir" nunca reiniciava o processo e a atualizacao
  // preparada nunca aplicava. Com pendente e sem mesa/pedido aberto, o
  // atalho reinicia o servidor uma vez; o iniciar aplica antes de operar.
  const pendente = lerPendente(raiz);
  const aplicarNaReabertura = Boolean(pendente) && Number(pendente.tentativas || 0) < 3 && !operacaoAberta(pastaDados);
  if (!aplicarNaReabertura && await servidorCorreto()) return true;

  const atual = await consultarServidor();
  if (atual.respondendo) {
    if (aplicarNaReabertura) registrar(`Atualizacao ${pendente.versao} preparada; reiniciando o servidor pelo atalho para aplicar antes de operar.`);
    const esperado = buildEsperado();
    registrar(`Servidor antigo ou de outro build respondendo em ${url} (build no ar: ${atual.dados.build_id || "sem identificacao"}; build esperado: ${esperado || "desenvolvimento"}). Encerrando forcadamente antes de abrir.`);
    await encerrarServidorAntigo({ raiz, motivo: "atalho com build antigo no ar", registrar });
  }

  // No Linux o servidor sobe pelo servico systemd quando ele aponta para
  // esta instalacao (Restart=on-failure e fora do grupo de quem chamou);
  // processo solto filho do atalho/atualizador morre junto com o grupo.
  let subiuPeloServico = false;
  if (process.platform === "linux") {
    try {
      const cat = spawnSync("systemctl", ["--user", "cat", "codariafood.service"], { encoding: "utf8", timeout: 10000 });
      if (cat.status === 0 && String(cat.stdout || "").includes(path.join(raiz, "scripts", "iniciar.mjs"))) {
        const r = spawnSync("systemctl", ["--user", "restart", "codariafood.service"], { encoding: "utf8", timeout: 30000 });
        subiuPeloServico = r.status === 0;
        registrar(subiuPeloServico ? "Servidor subindo pelo servico codariafood.service." : "systemctl restart codariafood.service falhou; subindo direto pelo atalho.");
      }
    } catch { }
  }
  if (!subiuPeloServico) {
    const filho = spawn(process.execPath, [path.join(raiz, "scripts", "iniciar.mjs")], {
      cwd: raiz,
      stdio: "ignore",
      detached: true,
      windowsHide: true,
      env: process.env,
    });
    filho.on("error", (erro) => registrar(`ERRO ao subir o servidor pelo atalho: ${erro.message}`));
    filho.unref();
  }

  const limite = Date.now() + 45000;
  while (Date.now() < limite) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    if (await servidorCorreto()) return true;
  }
  return false;
}

function argumentosNavegador() {
  const perfil = path.join(pastaDados, "perfil-navegador");
  try { mkdirSync(perfil, { recursive: true }); } catch { }
  const args = [
    `--app=${url}`,
    `--user-data-dir=${perfil}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-session-crashed-bubble",
  ];
  if (telaCheia) args.push("--start-fullscreen");
  else args.push("--start-maximized");
  return args;
}

async function abrirNavegador() {
  const args = argumentosNavegador();
  const candidatos = process.platform === "win32"
    ? [
        path.join(process.env["ProgramFiles"] || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
        path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
        path.join(process.env["ProgramFiles"] || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
        path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
        "chrome",
        "msedge",
      ]
    : ["chromium", "chromium-browser", "google-chrome", "microsoft-edge"];

  for (const comando of candidatos) {
    if (comando.includes(path.sep) && !existsSync(comando)) continue;
    if (await tentar(comando, args)) {
      registrar(`Navegador aberto direto em ${url}${telaCheia ? " em tela cheia. Para sair da tela cheia, aperte Esc." : "."}`);
      return true;
    }
  }

  registrar(`Chrome/Edge nao encontrados; abrindo ${url} no navegador padrao.`);
  if (process.platform === "win32") return tentar("cmd.exe", ["/c", "start", "", url]);
  if (process.platform === "darwin") return tentar("open", [url]);
  return tentar("xdg-open", [url]);
}

async function abrirLog() {
  if (!existsSync(arquivoLog)) return;
  if (process.platform === "win32") await tentar("notepad.exe", [arquivoLog]);
  else if (process.platform === "darwin") await tentar("open", [arquivoLog]);
  else await tentar("xdg-open", [arquivoLog]);
}

try {
  if (await garantirServidor()) {
    if (!(await abrirNavegador())) {
      registrar(`ERRO: servidor de pe em ${url}, mas nao consegui abrir o navegador. Abra manualmente ${url}.`);
      process.exitCode = 1;
    }
  } else {
    registrar(`ERRO: o CodariaFood nao respondeu com o build esperado em ${url}. O erro ficou registrado em ${arquivoLog}.`);
    await abrirLog();
    process.exitCode = 1;
  }
} catch (erro) {
  registrar(`ERRO ao abrir o CodariaFood: ${erro instanceof Error ? erro.message : String(erro)}`);
  await abrirLog();
  process.exitCode = 1;
}
