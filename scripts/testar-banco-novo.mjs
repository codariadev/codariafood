import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const servidor = path.join(raiz, ".next", "standalone", "server.js");
if (!existsSync(servidor)) {
  console.error("Rode npm run build antes: falta .next/standalone/server.js");
  process.exit(1);
}

function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  console.log("ok -", mensagem);
}

async function subir(pasta, porta, demo) {
  if (!existsSync(path.join(pasta, "server.js"))) {
    cpSync(path.join(raiz, ".next", "standalone"), pasta, { recursive: true });
    rmSync(path.join(pasta, "data"), { recursive: true, force: true });
  }
  const processo = spawn(process.execPath, [path.join(pasta, "server.js")], {
    cwd: pasta,
    env: { ...process.env, PORT: String(porta), HOSTNAME: "127.0.0.1", ...(demo ? { CODARIAFOOD_DEMO: "1" } : { CODARIAFOOD_DEMO: "" }) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let saida = "";
  processo.stdout.on("data", (d) => { saida += d; });
  processo.stderr.on("data", (d) => { saida += d; });
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    if (processo.exitCode !== null) throw new Error(`servidor caiu na porta ${porta}: ${saida.slice(-500)}`);
    try {
      const r = await fetch(`http://127.0.0.1:${porta}/api/estado`);
      if (r.status === 401 || r.ok) return processo;
    } catch { }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  processo.kill("SIGKILL");
  throw new Error(`servidor não subiu na porta ${porta}: ${saida.slice(-500)}`);
}

async function parar(processo) {
  if (!processo || processo.exitCode !== null) return;
  processo.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => processo.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 5000)).then(() => processo.kill("SIGKILL")),
  ]);
}

function conferirBanco(pasta) {
  const db = new DatabaseSync(path.join(pasta, "data", "codariafood.db"), { readOnly: true });
  const n = (sql) => db.prepare(sql).get().n;
  const resultado = {
    usuarios: db.prepare("SELECT nome,papel FROM usuarios ORDER BY id").all(),
    mesas: n("SELECT COUNT(*) AS n FROM mesas"),
    mesasAbertas: n("SELECT COUNT(*) AS n FROM mesas WHERE estado<>'livre'"),
    entregasAndamento: n("SELECT COUNT(*) AS n FROM mesas WHERE tipo='entrega' AND estado<>'livre'"),
    pedidos: n("SELECT COUNT(*) AS n FROM pedidos"),
    comandas: n("SELECT COUNT(*) AS n FROM comandas"),
    categorias: n("SELECT COUNT(*) AS n FROM categorias"),
    itens: n("SELECT COUNT(*) AS n FROM itens"),
  };
  db.close();
  return resultado;
}

const pastaProd = mkdtempSync(path.join(tmpdir(), "codariafood-prod-"));
const pastaDemo = mkdtempSync(path.join(tmpdir(), "codariafood-demo-"));
let processo = null;
try {
  processo = await subir(pastaProd, 3211, false);
  await parar(processo); processo = null;
  const prod = conferirBanco(pastaProd);
  afirmar(prod.mesasAbertas === 0, "produção banco novo: nenhuma mesa aberta");
  afirmar(prod.entregasAndamento === 0, "produção banco novo: nenhuma entrega em andamento");
  afirmar(prod.pedidos === 0 && prod.comandas === 0, "produção banco novo: nenhum pedido/comanda de exemplo");
  afirmar(prod.categorias === 0 && prod.itens === 0, "produção banco novo: cardápio zerado, sem exemplo");
  afirmar(prod.usuarios.length === 1 && prod.usuarios[0].papel === "dono", "produção banco novo: só o dono estrutural, sem equipe de exemplo");
  afirmar(prod.mesas === 55, "produção banco novo: mesas livres como estrutura (35 + balcão + entrega)");

  const db = new DatabaseSync(path.join(pastaProd, "data", "codariafood.db"));
  db.prepare("UPDATE mesas SET estado='aberta',cliente_nome='Cliente real' WHERE numero=1").run();
  db.prepare("UPDATE mesas SET estado='aberta',entrega_estado='preparando',cliente_nome='Entrega real' WHERE numero=951").run();
  db.close();
  processo = await subir(pastaProd, 3211, false);
  await parar(processo); processo = null;
  const existente = conferirBanco(pastaProd);
  afirmar(existente.mesasAbertas === 2 && existente.entregasAndamento === 1, "banco existente não é zerado nem recria exemplo ao reiniciar");
  afirmar(existente.itens === 0 && existente.usuarios.length === 1, "reiniciar não semeia exemplo em banco existente");

  processo = await subir(pastaDemo, 3212, true);
  const login = await fetch("http://127.0.0.1:3212/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin: "1000" }),
  });
  afirmar(login.ok, "demo: login do dono com PIN de exemplo continua");
  await parar(processo); processo = null;
  const demo = conferirBanco(pastaDemo);
  afirmar(demo.usuarios.length === 5 && demo.itens >= 5 && demo.categorias === 3, "demo banco novo: equipe e cardápio de exemplo continuam");
  afirmar(demo.mesasAbertas === 0 && demo.pedidos === 0, "demo banco novo: mesas livres, sem pedido de exemplo aberto");
  console.log("Banco novo zerado em produção e exemplo só no demo: todos os cenários passaram");
} finally {
  await parar(processo);
  rmSync(pastaProd, { recursive: true, force: true });
  rmSync(pastaDemo, { recursive: true, force: true });
}
