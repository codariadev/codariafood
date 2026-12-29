import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const base = process.env.CODARIAFOOD_URL || "http://localhost:3100";
const versao = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
let aceitar = false;
const recebidos = [];
const crm = createServer((req, res) => {
  let corpo = "";
  req.on("data", (parte) => { corpo += parte; });
  req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    if (req.url.startsWith("/manifesto")) return res.end(JSON.stringify({ versao, build_id: "teste", pacote_url: "http://127.0.0.1:3199/pacote.tar.gz", sha256: "0".repeat(64) }));
    if (req.url.startsWith("/sincronia/copias")) return res.end(JSON.stringify({ copias: [] }));
    if (req.url.startsWith("/sincronia/enviar")) {
      const dados = JSON.parse(corpo || "{}");
      recebidos.push(...(dados.itens || []).map((item) => item.tipo));
      if (!aceitar) { res.statusCode = 503; return res.end(JSON.stringify({ erro: "CRM fora do ar no teste" })); }
      return res.end(JSON.stringify({ aceitos: (dados.itens || []).map((item) => item.chave), destino: "teste" }));
    }
    return res.end("{}");
  });
});
await new Promise((resolve) => crm.listen(3199, "127.0.0.1", resolve));

function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  console.log("ok -", mensagem);
}
async function chamar(caminho, cookie, corpo) {
  const r = await fetch(`${base}${caminho}`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(corpo) });
  return { status: r.status, dados: await r.json().catch(() => ({})) };
}

const login = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: "1000" }) });
afirmar(login.ok, "login dono demo");
const dono = login.headers.get("set-cookie").split(";")[0];
let r = await chamar("/api/acoes", dono, { acao: "salvar_config", nova_senha_mestre: "senha-mestre-teste", config: { sincronia_ativa: "sim", sincronia_chave: "chave-teste" } });
afirmar(r.status === 200, `sincronia ligada no teste (${r.status} ${r.dados.erro || ""})`);

// Com pendencia e CRM recusando: Atualizar segura e nao troca nada.
await chamar("/api/acoes", dono, { acao: "abrir_mesa", numero: 3 });
r = await chamar("/api/atualizacao", dono, { confirmou_operacao_aberta: true });
afirmar(r.status === 409 && r.dados.precisa_sincronizar, "com pendencia sem sincronizar, atualizacao segura");
afirmar(recebidos.length > 0, "tentou sincronizar antes de atualizar");
afirmar(r.dados.sincronia.pendentes > 0, "pendencias continuam na fila, nada apagado");

// CRM aceitando: sincroniza primeiro e continua a atualizacao.
aceitar = true;
const antes = recebidos.length;
r = await chamar("/api/atualizacao", dono, { confirmou_operacao_aberta: true });
afirmar(r.status === 200 && r.dados.iniciada, `sincronizou e continuou a atualizacao (${r.status} ${r.dados.erro || ""})`);
afirmar(recebidos.length > antes, "pendencias subiram antes da troca");

// Sem pendencia: Atualizar segue direto.
r = await chamar("/api/atualizacao", dono, { confirmou_operacao_aberta: true });
afirmar(r.status === 200 && r.dados.iniciada, "sem pendencia, atualizacao segue direto");
crm.close();
console.log("ATUALIZACAO SINCRONIA OK");
