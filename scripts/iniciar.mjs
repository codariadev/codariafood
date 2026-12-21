import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const filho = spawn(process.execPath, [nextBin, "start", "-H", "0.0.0.0", "-p", "3100"], {
  cwd: raiz,
  stdio: "inherit",
  env: { ...process.env, SESSION_SECRET: process.env.SESSION_SECRET || "codariafood-local-troque-esta-chave" },
});
filho.on("exit", (codigo) => process.exit(codigo ?? 0));
