import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const aqui = path.dirname(fileURLToPath(import.meta.url));
const r = spawnSync(process.execPath, [path.join(aqui, "testar-mesa-vazia-garcom-pagamento.mjs")], { stdio: "inherit", env: process.env });
process.exit(r.status ?? 1);
