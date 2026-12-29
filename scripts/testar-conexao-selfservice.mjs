import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
if (!existsSync(path.join(raiz, ".next", "standalone", "server.js"))) {
  console.error("Rode npm run build antes");
  process.exit(1);
}
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  console.log("ok -", mensagem);
}
async function subir(pasta, porta, demo) {
  cpSync(path.join(raiz, ".next", "standalone"), pasta, { recursive: true });
  rmSync(path.join(pasta, "data"), { recursive: true, force: true });
  const processo = spawn(process.execPath, [path.join(pasta, "server.js")], {
    cwd: pasta,
    env: { ...process.env, PORT: String(porta), HOSTNAME: "127.0.0.1", CODARIAFOOD_DEMO: demo ? "1" : "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let saida = "";
  processo.stdout.on("data", (d) => { saida += d; });
  processo.stderr.on("data", (d) => { saida += d; });
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    if (processo.exitCode !== null) throw new Error(`servidor caiu: ${saida.slice(-500)}`);
    try {
      const r = await fetch(`http://127.0.0.1:${porta}/api/estado`);
      if (r.status === 401 || r.ok) return processo;
    } catch { }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  processo.kill("SIGKILL");
  throw new Error("servidor não subiu");
}
async function parar(processo) {
  if (!processo || processo.exitCode !== null) return;
  processo.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => processo.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 5000)).then(() => processo.kill("SIGKILL")),
  ]);
}
function cliente(porta) {
  let cookie = "";
  return {
    async chamar(caminho, corpo, extras = {}) {
      const r = await fetch(`http://127.0.0.1:${porta}${caminho}`, {
        method: corpo ? "POST" : "GET",
        headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}), ...extras },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
      const setCookie = r.headers.get("set-cookie");
      if (setCookie) cookie = setCookie.split(";")[0];
      return { status: r.status, dados: await r.json().catch(() => ({})) };
    },
  };
}

const tela = readFileSync(path.join(raiz, "src/app/tela.tsx"), "utf8");
afirmar(tela.includes("Sem conexão com o caixa") && tela.includes("AbortSignal.timeout(8000)"), "cliente: banner de desconectado e timeout nos envios");
afirmar(tela.includes("mesa-piscando-pdv") && tela.includes("aguardando pagamento no PDV"), "cliente: PDV pisca com alarme aguardando pagamento");
afirmar(!tela.includes("Abrir painel do garçom (ponto fixo)"), "login sem card/botão separado de ponto fixo");

const pastaDemo = mkdtempSync(path.join(tmpdir(), "codariafood-conexao-demo-"));
const pastaProd = mkdtempSync(path.join(tmpdir(), "codariafood-conexao-prod-"));
let processo = null;
try {
  processo = await subir(pastaDemo, 3221, true);
  const dono = cliente(3221);
  let r = await dono.chamar("/api/login", { pin: "1000" });
  afirmar(r.status === 200 && r.dados.usuario.papel === "dono", "demo: dono entra e abre dono");
  r = await dono.chamar("/api/estado");
  const item = r.dados.itens[0];
  afirmar(Boolean(item), "demo: cardápio de exemplo existe");

  r = await dono.chamar("/api/acoes", { acao: "abrir_mesa", numero: 1 });
  afirmar(r.status === 200, "cenário a/b: mesa abre na rede local (internet irrelevante)");
  const uuid = "teste-offline-1";
  r = await dono.chamar("/api/acoes", { acao: "criar_pedido", numero: 1, itens: [{ item_id: item.id, nome: item.nome, quantidade: 1 }], cliente_uuid: uuid, feito_em: new Date().toISOString(), da_fila_offline: true });
  const pedidoId = r.dados.pedido_id;
  afirmar(r.status === 200 && pedidoId, "cenário h: pedido da fila offline sincroniza");
  r = await dono.chamar("/api/acoes", { acao: "criar_pedido", numero: 1, itens: [{ item_id: item.id, nome: item.nome, quantidade: 1 }], cliente_uuid: uuid, feito_em: new Date().toISOString(), da_fila_offline: true });
  afirmar(r.dados.duplicado === true && r.dados.pedido_id === pedidoId, "cenário h: reenvio com mesmo código não duplica");

  const cozinha = cliente(3221);
  r = await cozinha.chamar("/api/login", { pin: "3000" });
  afirmar(r.dados.usuario.papel === "cozinha", "terminal cozinha abre cozinha");
  r = await cozinha.chamar("/api/estado");
  afirmar(r.dados.pedidos.some((p) => p.id === pedidoId) && !r.dados.caixa, "cozinha vê fila, sem caixa");
  r = await cozinha.chamar("/api/acoes", { acao: "abrir_mesa", numero: 2 });
  afirmar(r.status === 403, "cozinha barrada em ação de caixa/garçom");

  r = await dono.chamar("/api/acoes", { acao: "checkout_mesa", numero: 1, formas: [{ forma: "pix", valor_centavos: item.preco_centavos }] });
  if (r.status !== 200) {
    await cozinha.chamar("/api/acoes", { acao: "iniciar_preparo", pedido_id: pedidoId });
    await cozinha.chamar("/api/acoes", { acao: "finalizar_pedido", pedido_id: pedidoId });
    const garcom = cliente(3221);
    await garcom.chamar("/api/login", { pin: "4001" });
    await garcom.chamar("/api/acoes", { acao: "entregar_pedido", pedido_id: pedidoId });
    r = await dono.chamar("/api/acoes", { acao: "checkout_mesa", numero: 1, formas: [{ forma: "pix", valor_centavos: item.preco_centavos }] });
  }
  afirmar(r.status === 200, "mesa fecha no caixa");
  r = await dono.chamar("/api/acoes", { acao: "criar_pedido", numero: 1, itens: [{ item_id: item.id, nome: item.nome, quantidade: 2 }], cliente_uuid: "teste-conflito-1", feito_em: new Date().toISOString(), da_fila_offline: true });
  afirmar(r.status === 200 && r.dados.conflito === true, "cenário c/h: mesa fechou no meio-tempo, pedido cai para decisão do caixa");
  r = await dono.chamar("/api/estado");
  afirmar(r.dados.pedidos_conflito.length === 1, "caixa vê conflito pendente");
  const conflitoId = r.dados.pedidos_conflito[0].id;
  r = await dono.chamar("/api/acoes", { acao: "aprovar_conflito", conflito_id: conflitoId });
  afirmar(r.status === 200 && r.dados.pedido_id, "caixa aprova conflito e lança pedido");
  r = await dono.chamar("/api/estado");
  afirmar(r.dados.mesas.find((m) => m.numero === 1).estado === "aberta" && r.dados.pedidos_conflito.length === 0, "aprovar reabre comanda e limpa conflito");

  r = await dono.chamar("/api/acoes", { acao: "salvar_config", config: { self_service_ativo: "sim" } });
  afirmar(r.status === 200, "dono liga self-service nas configurações");
  r = await dono.chamar("/api/acoes", { acao: "vincular_tablet", numero: 5 });
  const token = r.dados.tablet_token;
  afirmar(Boolean(token), "tablet vinculado à mesa 5");
  const tablet = cliente(3221);
  const cab = { "x-tablet-token": token };
  r = await tablet.chamar("/api/tablet", null, cab);
  afirmar(r.dados.mesa.numero === 5 && r.dados.mesa.estado === "livre", "tablet só vê a própria mesa");
  r = await tablet.chamar("/api/tablet", { acao: "abrir_mesa_cliente", nome: "", telefone: "" }, cab);
  afirmar(r.status === 400, `abrir mesa sem nome/telefone é recusado (${r.status} ${JSON.stringify(r.dados)})`);
  r = await tablet.chamar("/api/tablet", { acao: "abrir_mesa_cliente", nome: "Maria Silva", telefone: "48999998888" }, cab);
  afirmar(r.status === 200 && r.dados.mesa.estado === "aberta", "cliente abre mesa com nome e telefone");
  r = await tablet.chamar("/api/tablet", { acao: "criar_pedido", itens: [{ item_id: item.id, nome: item.nome, quantidade: 1, preco_centavos: 1 }], cliente_uuid: "tablet-1", feito_em: new Date().toISOString() }, cab);
  afirmar(r.status === 200 && r.dados.pedido_id, "pedido self-service criado");
  const pedidoTablet = r.dados.pedido_id;
  r = await dono.chamar("/api/estado");
  const mesa5 = r.dados.mesas.find((m) => m.numero === 5);
  afirmar(mesa5.cliente_nome === "Maria Silva" && mesa5.cliente_telefone === "48999998888", "nome e telefone na comanda visíveis no PDV");
  afirmar(r.dados.pedidos.find((p) => p.id === pedidoTablet)?.origem === "self_service", "pedido identificado como self-service");
  afirmar(mesa5.total_centavos === item.preco_centavos, "preço vem do cardápio, cliente não altera");
  r = await tablet.chamar("/api/tablet", { acao: "chamar_garcom" }, cab);
  afirmar(r.dados.mesa.chamado_garcom === true, "chamar garçom pelo tablet");
  r = await dono.chamar("/api/acoes", { acao: "atender_chamado", numero: 5 });
  afirmar(r.status === 200, "caixa atende chamado");
  r = await tablet.chamar("/api/tablet", { acao: "fechar_conta" }, cab);
  afirmar(r.dados.mesa.estado === "checkout" && r.dados.mesa.aguardando_pagamento_pdv === true, "fechar pelo tablet aguarda pagamento no PDV");
  r = await dono.chamar("/api/estado");
  afirmar(r.dados.mesas.find((m) => m.numero === 5).aguardando_pagamento_pdv === 1, "PDV vê mesa aguardando pagamento (pisca + alarme na tela)");
  r = await tablet.chamar("/api/tablet", { acao: "sair_modo", login: "ninguem", senha: "errada" }, cab);
  afirmar(r.status === 401, "sair do modo tablet sem credencial da equipe é recusado");
  r = await dono.chamar("/api/acoes", { acao: "reabrir_mesa", numero: 5 });
  afirmar(r.status === 200, "caixa reabre mesa e limpa aguardando pagamento");
  r = await dono.chamar("/api/estado");
  afirmar(r.dados.mesas.find((m) => m.numero === 5).aguardando_pagamento_pdv === 0, "reabrir limpa o aviso do PDV");
  r = await dono.chamar("/api/acoes", { acao: "salvar_config", config: { acesso_garcom: "pin_fixo" } });
  afirmar(r.status === 200, "dono liga ponto fixo nas configurações");
  r = await dono.chamar("/api/acoes", { acao: "salvar_usuario", id: 0, nome: "Terminal Salão", papel: "garcom", pin: "4321", login: "terminal.salao", senha: "senha123", ativo: true, ponto_fixo: true });
  afirmar(r.status === 200, "dono cria login marcado como ponto fixo");
  r = await dono.chamar("/api/acoes", { acao: "salvar_usuario", id: 0, nome: "Garçom Mobile", papel: "garcom", pin: "4322", login: "garcom.mobile", senha: "senha123", ativo: true, ponto_fixo: false });
  afirmar(r.status === 200, "dono cria login garçom mobile");
  const terminal = cliente(3221);
  r = await terminal.chamar("/api/login", { usuario: "terminal.salao", senha: "senha123" });
  afirmar(r.dados.usuario?.metodo === "ponto_fixo", "login ponto fixo abre direto o ponto fixo pela tela normal");
  const mobile = cliente(3221);
  r = await mobile.chamar("/api/login", { usuario: "garcom.mobile", senha: "senha123" });
  afirmar(r.dados.usuario?.papel === "garcom" && !r.dados.usuario?.metodo, "login comum abre garçom mobile");
  r = await terminal.chamar("/api/acoes", { acao: "criar_pedido", numero: 1, itens: [{ item_id: item.id, quantidade: 1 }] });
  afirmar(r.status === 401, "ponto fixo sem identificação do garçom não lança pedido");
  r = await terminal.chamar("/api/acoes", { acao: "salvar_config", config: { self_service_ativo: "nao" } });
  afirmar(r.status === 403, "ponto fixo barrado em configuração do dono");
  await parar(processo); processo = null;

  processo = await subir(pastaProd, 3222, false);
  const prod = cliente(3222);
  r = await prod.chamar("/api/login", { pin: "1000" });
  afirmar(r.status !== 200, "produção: PIN de fábrica não entra");
  r = await prod.chamar("/api/tablet", null, { "x-tablet-token": "qualquer" });
  afirmar(r.status === 403, "produção sem módulo/config: self-service bloqueado com motivo");
  await parar(processo); processo = null;
  console.log("TODOS OS CENÁRIOS SIMULADOS PASSARAM");
} finally {
  await parar(processo);
  rmSync(pastaDemo, { recursive: true, force: true });
  rmSync(pastaProd, { recursive: true, force: true });
}
