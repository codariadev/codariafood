import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.CODARIAFOOD_URL || "http://localhost:3100";
const telaCheia = process.argv.includes("--tela-cheia");
const arquivoLog = path.join(process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data"), "codariafood.log");

function tentar(comando, args) {
  return new Promise((resolve) => {
    const filho = spawn(comando, args, { stdio: "ignore", detached: true, windowsHide: true });
    filho.on("error", () => resolve(false));
    filho.on("spawn", () => { filho.unref(); resolve(true); });
  });
}

async function servidorRespondendo() {
  try {
    const resposta = await fetch(`${url}/api/login`, { signal: AbortSignal.timeout(1200) });
    return resposta.ok;
  } catch {
    return false;
  }
}

async function garantirServidor() {
  if (await servidorRespondendo()) return true;
  const filho = spawn(process.execPath, [path.join(raiz, "scripts", "iniciar.mjs")], {
    cwd: raiz,
    stdio: "ignore",
    detached: true,
    windowsHide: true,
    env: process.env,
  });
  filho.on("error", () => { });
  filho.unref();
  const limite = Date.now() + 45000;
  while (Date.now() < limite) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    if (await servidorRespondendo()) return true;
  }
  return false;
}

async function abrirNavegador() {
  if (telaCheia) {
    const candidatos = process.platform === "win32"
      ? [
          [path.join(process.env["ProgramFiles"] || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"), [`--kiosk=${url}`]],
          [path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"), [`--kiosk=${url}`]],
          [path.join(process.env["ProgramFiles"] || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"), [`--kiosk=${url}`]],
          [path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"), [`--kiosk=${url}`]],
          ["chrome", [`--kiosk=${url}`]],
          ["msedge", [`--kiosk=${url}`]],
        ]
      : [["chromium", [`--kiosk=${url}`]], ["chromium-browser", [`--kiosk=${url}`]], ["google-chrome", [`--kiosk=${url}`]], ["microsoft-edge", [`--kiosk=${url}`]]];
    for (const [comando, args] of candidatos) {
      if (comando.includes(path.sep) && !existsSync(comando)) continue;
      if (await tentar(comando, args)) return;
    }
  }
  if (process.platform === "win32") await tentar("cmd.exe", ["/c", "start", "", url]);
  else if (process.platform === "darwin") await tentar("open", [url]);
  else await tentar("xdg-open", [url]);
}

async function abrirLog() {
  if (!existsSync(arquivoLog)) return;
  if (process.platform === "win32") await tentar("notepad.exe", [arquivoLog]);
  else if (process.platform === "darwin") await tentar("open", [arquivoLog]);
  else await tentar("xdg-open", [arquivoLog]);
}

if (await garantirServidor()) {
  await abrirNavegador();
} else {
  console.error(`O CodariaFood nao respondeu em ${url}. O erro ficou registrado em ${arquivoLog}.`);
  await abrirLog();
  process.exitCode = 1;
}
