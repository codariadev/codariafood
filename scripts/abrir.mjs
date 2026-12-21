import { spawn } from "node:child_process";

const url = process.env.CODARIAFOOD_URL || "http://localhost:3100";
const telaCheia = process.argv.includes("--tela-cheia");

function tentar(comando, args) {
  return new Promise((resolve) => {
    const filho = spawn(comando, args, { stdio: "ignore", detached: true, shell: process.platform === "win32" });
    filho.on("error", () => resolve(false));
    filho.on("spawn", () => { filho.unref(); resolve(true); });
  });
}

async function abrir() {
  if (telaCheia) {
    const navegadores = process.platform === "win32"
      ? [["chrome", [`--kiosk=${url}`]], ["msedge", [`--kiosk=${url}`]]]
      : [["chromium", [`--kiosk=${url}`]], ["chromium-browser", [`--kiosk=${url}`]], ["google-chrome", [`--kiosk=${url}`]], ["microsoft-edge", [`--kiosk=${url}`]]];
    for (const [comando, args] of navegadores) {
      if (await tentar(comando, args)) return;
    }
  }
  if (process.platform === "win32") await tentar("cmd", ["/c", "start", "", url]);
  else if (process.platform === "darwin") await tentar("open", [url]);
  else await tentar("xdg-open", [url]);
}

abrir();
