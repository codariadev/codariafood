import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const servidorPronto = path.join(raiz, "server.js");
const pacotePronto = existsSync(servidorPronto) && existsSync(path.join(raiz, "pacote-pronto.json"));
const pastaDados = path.join(raiz, "data");
mkdirSync(pastaDados, { recursive: true });
const arquivoChave = path.join(pastaDados, ".chave-sessao");
let chaveSessao = process.env.SESSION_SECRET || "";
if (!chaveSessao) {
  if (existsSync(arquivoChave)) chaveSessao = readFileSync(arquivoChave, "utf8").trim();
  if (!chaveSessao) {
    chaveSessao = randomBytes(32).toString("hex");
    writeFileSync(arquivoChave, chaveSessao, { mode: 0o600 });
  }
}
const comando = pacotePronto
  ? [servidorPronto]
  : [createRequire(import.meta.url).resolve("next/dist/bin/next"), "start", "-H", "0.0.0.0", "-p", "3100"];
const filho = spawn(process.execPath, comando, {
  cwd: raiz,
  stdio: "inherit",
  env: { ...process.env, SESSION_SECRET: chaveSessao, PORT: "3100", HOSTNAME: "0.0.0.0" },
});
filho.on("exit", (codigo) => process.exit(codigo ?? 0));
