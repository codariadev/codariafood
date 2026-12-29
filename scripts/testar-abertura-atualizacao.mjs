// Abertura do caixa: sem atualizacao abre direto; primeira abertura depois
// de atualizar envia os logs do primeiro inicio (fila duravel) uma vez so.
// Uso: servidor no ar com CODARIAFOOD_ATUALIZACAO_URL apontando para um
// manifesto da MESMA versao/build e CODARIAFOOD_DATA_DIR conhecido.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const base = process.env.CODARIAFOOD_URL || "http://127.0.0.1:3196";
const dados = process.env.CODARIAFOOD_DATA_DIR;
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  console.log("ok -", mensagem);
}
const r1 = await fetch(`${base}/api/atualizacao?abertura=1`);
const d1 = await r1.json();
afirmar(r1.ok && d1.abertura?.estado === "sem_atualizacao", `sem atualizacao, abre direto (${JSON.stringify(d1.abertura)})`);
const r2 = await fetch(`${base}/api/atualizacao?abertura=1`);
const d2 = await r2.json();
afirmar(d2.abertura?.estado === "sem_atualizacao" && d2.abertura?.ja_conferida === true, "segunda abertura no mesmo inicio nao procura de novo (F5 nao dispara atualizacao)");
if (dados) {
  afirmar(!existsSync(path.join(dados, "primeiro-inicio-pos-atualizacao.json")), "marca do primeiro inicio consumida apos enviar os logs");
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const banco = new DatabaseSync(path.join(dados, "codariafood.db"), { readOnly: true });
  try {
    const linhas = banco.prepare("SELECT tipo, mensagem FROM logs_fila WHERE tipo='primeiro_inicio_pos_atualizacao'").all();
    afirmar(linhas.length === 1, `log do primeiro inicio pos-atualizacao na fila de envio (${linhas.length})`);
  } finally { banco.close(); }
}
console.log("ABERTURA ATUALIZACAO OK");
