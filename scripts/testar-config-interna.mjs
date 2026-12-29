import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const servidor = path.join(raiz, ".next", "standalone", "server.js");
if (!existsSync(servidor)) { console.error("Rode npm run build antes"); process.exit(1); }
const pasta = mkdtempSync(path.join(tmpdir(), "food-config-"));
cpSync(path.join(raiz, ".next", "standalone"), pasta, { recursive: true });
rmSync(path.join(pasta, "data"), { recursive: true, force: true });
const porta = 3199;
const base = `http://127.0.0.1:${porta}`;
let processo;
function afirmar(c, m) { if (!c) throw new Error(m); console.log("ok -", m); }
async function subir() {
  processo = spawn(process.execPath, [path.join(pasta, "server.js")], { cwd: pasta, env: { ...process.env, PORT: String(porta), HOSTNAME: "127.0.0.1", CODARIAFOOD_DEMO: "1" }, stdio: ["ignore", "pipe", "pipe"] });
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    try { const r = await fetch(`${base}/api/estado`); if (r.status === 401 || r.ok) return; } catch { }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("servidor nao subiu");
}
async function parar() { if (processo && processo.exitCode === null) { processo.kill("SIGTERM"); await new Promise((r) => processo.once("exit", r)); } }

await subir();
let r = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: "1000" }) });
afirmar(r.ok, "login dono demo");
const cookie = r.headers.get("set-cookie").split(";")[0];
await parar();

// Chaves internas como as que o sistema grava sozinho em producao
const db = new DatabaseSync(path.join(pasta, "data", "codariafood.db"));
const gravar = db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor");
gravar.run("logs_ultimo_envio_em", "2026-12-29T13:00:00.000Z");
gravar.run("logs_ultimo_erro", "");
gravar.run("sincronia_estado", "sincronizado");
gravar.run("pagamentos_erro", "");
gravar.run("assinatura_estado", "ativa");
db.close();

await subir();
r = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: "1000" }) });
const cookie2 = r.headers.get("set-cookie").split(";")[0];
const chamar = async (corpo) => {
  const resp = await fetch(`${base}/api/acoes`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie2 }, body: JSON.stringify(corpo) });
  return { status: resp.status, dados: await resp.json().catch(() => ({})) };
};
const estado = await (await fetch(`${base}/api/estado`, { headers: { Cookie: cookie2 } })).json();
afirmar(!("logs_ultimo_envio_em" in estado.config), "estado nao expoe logs_ultimo_envio_em para a tela");
afirmar(!("logs_ultimo_erro" in estado.config), "estado nao expoe logs_ultimo_erro para a tela");

// Como a tela faz: devolve a config inteira, inclusive se algo interno vazar
const configTela = { ...estado.config, logs_ultimo_envio_em: "2026-12-29T13:00:00.000Z", logs_ultimo_erro: "", sincronia_estado: "sincronizado", pagamentos_erro: "", assinatura_estado: "ativa" };

const casos = [
  ["fechamento_garcom", "sim"], ["pagamento_modo", "mesa"],
  ["taxa_entrega_centavos", "800"],
  ["repasse_modo", "quem_entregou"], ["repasse_base", "pedido"], ["repasse_percentual", "12"],
  ["notificar", "pdv"], ["som_cozinha_novo", "nao"], ["som_cozinha_intensidade", "normal"],
  ["som_pronto_garcom", "nao"], ["som_pronto_pdv", "nao"],
  ["impressora_pedidos", "sim"], ["impressora_fechamento", "nao"],
  ["bloqueio_estoque", "sim"], ["controla_estoque", "sim"],
  ["login_todos", "sim"], ["acesso_garcom", "pin_fixo"],
  ["backup_automatico", "nao"], ["backup_retencao_dias", "30"],
  ["cooldown_minutos", "10"], ["cooldown_teto_mesas", "8"],
  ["self_service_ativo", "sim"], ["sincronia_ativa", "nao"],
  ["nome_estabelecimento", "Restaurante teste"],
];
let configAtual = { ...configTela };
for (const [chave, valor] of casos) {
  const { status, dados } = await chamar({ acao: "salvar_config", config: { ...configAtual, [chave]: valor } });
  afirmar(status === 200 && !dados.erro, `salvar ${chave}=${valor} com config inteira da tela (${dados.erro || status})`);
  afirmar(String(dados.config?.[chave]) === valor, `${chave} persistiu como ${valor}`);
  configAtual = { ...dados.config, logs_ultimo_envio_em: "2026-12-29T13:00:00.000Z", logs_ultimo_erro: "" };
}
const fim = await (await fetch(`${base}/api/estado`, { headers: { Cookie: cookie2 } })).json();
afirmar(fim.config.fechamento_garcom === "sim" && fim.config.taxa_entrega_centavos === "800" && fim.config.repasse_percentual === "12", "fechamento, taxa e repasse conferidos no estado final");
await parar();
const db2 = new DatabaseSync(path.join(pasta, "data", "codariafood.db"), { readOnly: true });
const log = db2.prepare("SELECT valor FROM configuracoes WHERE chave='logs_ultimo_envio_em'").get();
afirmar(log?.valor === "2026-12-29T13:00:00.000Z", "dado interno antigo preservado, nada apagado");
db2.close();
rmSync(pasta, { recursive: true, force: true });
console.log("TODOS OS TESTES DE CONFIGURACAO PASSARAM");
