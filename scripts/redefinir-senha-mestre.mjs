import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const raiz = process.cwd();
const dir = process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data");
const arquivo = path.join(dir, "codariafood.db");
if (!fs.existsSync(arquivo)) {
  console.error(`Banco não encontrado em ${arquivo}. Rode na pasta instalada do CodariaFood, com o sistema encerrado.`);
  process.exit(1);
}
const copia = `${arquivo}.antes-redefinir-senha-mestre-${new Date().toISOString().replace(/[:.]/g, "-")}`;
fs.copyFileSync(arquivo, copia);
const db = new DatabaseSync(arquivo);
try {
  const existia = db.prepare("SELECT valor FROM configuracoes WHERE chave='senha_mestre_hash'").get();
  db.prepare("DELETE FROM configuracoes WHERE chave='senha_mestre_hash'").run();
  console.log(existia ? "Senha mestre removida. Abra o CodariaFood e defina uma nova ao alterar a cópia na nuvem ou a cobrança." : "Este caixa ainda não tinha senha mestre. Abra o CodariaFood e defina a primeira ao alterar a cópia na nuvem ou a cobrança.");
  console.log(`Cópia de segurança do banco: ${copia}`);
  console.log("Nenhum dado do restaurante foi apagado.");
} finally {
  db.close();
}
