import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const porta = 3217;
const base = `http://127.0.0.1:${porta}`;
const dadosDir = mkdtempSync(path.join(tmpdir(), "codariafood-auditoria-a-"));
let ok = 0;
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(`FALHOU: ${mensagem}`);
  ok += 1;
  console.log("ok -", mensagem);
}
const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const expToken = (token) => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()).exp;

const envExemplo = readFileSync(path.join(raiz, ".env.example"), "utf8");
afirmar(envExemplo.split(/\r?\n/).every((linha) => !/^[A-Z0-9_]+=/.test(linha) || linha.endsWith("=")), ".env.example sem nenhum valor preenchido");
afirmar(!existsSync(path.join(raiz, "scripts", "remover-codariafood.ps1")), "script de remocao perigoso fora da arvore");
afirmar(!readFileSync(path.join(raiz, "README.md"), "utf8").includes("remover-codariafood"), "README sem referencia ao script de remocao");
afirmar(readFileSync(path.join(raiz, "scripts", "gerar-pacote.mjs"), "utf8").includes(".env.example com valor preenchido"), "gerador barra .env.example com segredo");
afirmar(readFileSync(path.join(raiz, "src", "app", "tela.tsx"), "utf8").includes("configServidorRef"), "cliente preserva config em edicao no polling");
afirmar(readFileSync(path.join(raiz, "src", "app", "telas", "dono.tsx"), "utf8").includes("não bloqueia abrir mesa"), "cooldown rotulado como regra de repasse");

const servidor = spawn(process.execPath, [path.join(raiz, "node_modules", "next", "dist", "bin", "next"), "dev", "-H", "127.0.0.1", "-p", String(porta)], {
  cwd: raiz,
  env: {
    ...process.env,
    CODARIAFOOD_DATA_DIR: dadosDir,
    CODARIAFOOD_DEMO: "1",
    CODARIAFOOD_ROTAS_TESTE: "1",
    CODARIAFOOD_SESSAO_MS: "6000",
    CODARIAFOOD_SESSAO_GARCOM_MS: "10000",
    CODARIAFOOD_COMANDA_VALIDADE_SEGUNDOS: "4",
    SESSION_SECRET: "segredo-so-do-teste-local-auditoria-a",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let saidaServidor = "";
servidor.stdout.on("data", (d) => { saidaServidor += d; });
servidor.stderr.on("data", (d) => { saidaServidor += d; });

async function esperarServidor() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const r = await fetch(`${base}/api/login`);
      if (r.ok) return;
    } catch {}
    await dormir(500);
  }
  throw new Error(`servidor nao subiu:\n${saidaServidor.slice(-3000)}`);
}

function cliente(token) {
  return { token };
}
async function chamar(cli, caminho, opcoes = {}) {
  const r = await fetch(`${base}${caminho}`, {
    ...opcoes,
    headers: { "Content-Type": "application/json", ...(cli?.token ? { Authorization: `Bearer ${cli.token}` } : {}), ...(opcoes.headers || {}) },
  });
  const dados = await r.json().catch(() => ({}));
  if (cli && dados.sessao_token) cli.token = dados.sessao_token;
  return { status: r.status, dados };
}
async function entrar(pin) {
  const r = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
  const dados = await r.json();
  afirmar(r.ok && dados.token, `login PIN ${pin}`);
  return cliente(dados.token);
}
async function agir(cli, corpo, esperado = 200) {
  const { status, dados } = await chamar(cli, "/api/acoes", { method: "POST", body: JSON.stringify(corpo) });
  afirmar(status === esperado, `${corpo.acao} retornou ${status}${dados.erro ? `: ${dados.erro}` : ""}`);
  return dados;
}
async function estado(cli, esperado = 200) {
  const { status, dados } = await chamar(cli, "/api/estado");
  afirmar(status === esperado, `estado retornou ${status}`);
  return dados;
}

try {
  await esperarServidor();
  const dono = await entrar("1000");
  const garcom = await entrar("4001");
  const recepcao = await entrar("2000");
  afirmar(expToken(garcom.token) - Date.now() > expToken(dono.token) - Date.now() + 2000, "sessao do garcom dura mais que a do dono (30d contra 12h em producao)");

  let dados = await estado(dono);
  afirmar(dados.config.primeiro_uso_concluido !== "sim", "primeiro uso aberto no comeco");
  afirmar(Array.isArray(dados.pins_padrao) && dados.pins_padrao.length === 5, "PINs padrao da demo sinalizados pela marca");
  const bebida = dados.itens.find((i) => i.nome === "Refrigerante lata");
  afirmar(Boolean(bebida), "item sem cozinha existe para o fluxo");

  dados = await agir(dono, { acao: "salvar_config", config: { nome_estabelecimento: "Restaurante Auditoria", pagamento_modo: "mesa", self_service_ativo: "sim" } });
  afirmar(dados.config.primeiro_uso_concluido !== "sim", "salvar o nome nao conclui o primeiro uso");
  await agir(dono, { acao: "salvar_config", config: { nome_estabelecimento: "Nao Pode Gravar", pagamento_modo: "invalido" } }, 400);
  dados = await estado(dono);
  afirmar(dados.config.nome_estabelecimento === "Restaurante Auditoria", "salvar_config invalido nao grava metade (transacional)");

  await agir(dono, { acao: "verificar_senha_mestre" }, 403);
  await agir(dono, { acao: "verificar_senha_mestre", nova_senha_mestre: "curta" }, 403);
  dados = await agir(dono, { acao: "verificar_senha_mestre", nova_senha_mestre: "mestre-auditoria-a" });
  afirmar(dados.suporte_liberado === true && dados.config.senha_mestre_definida === "sim", "definir a senha mestre libera o suporte e fica gravada");
  await agir(dono, { acao: "verificar_senha_mestre", senha_mestre: "errada-errada" }, 403);
  await agir(dono, { acao: "restaurar_nuvem", confirmou_restauracao: true, senha_mestre: "errada-errada" }, 403);
  await agir(dono, { acao: "sincronia_comecar_do_zero", confirmou_comecar_do_zero: true, senha_mestre: "errada-errada" }, 403);

  await agir(dono, { acao: "abrir_mesa", numero: 1 });
  dados = await agir(dono, { acao: "checkout_mesa", numero: 1 });
  afirmar(dados.mesas.find((m) => m.numero === 1).estado === "livre", "mesa vazia total zero fecha sem formas e volta livre");

  await agir(garcom, { acao: "abrir_mesa", numero: 2 });
  dados = await agir(garcom, { acao: "criar_pedido", numero: 2, itens: [{ item_id: bebida.id, quantidade: 2 }] });
  const pedido2 = dados.pedidos.find((p) => p.mesa_numero === 2);
  await agir(garcom, { acao: "entregar_pedido", pedido_id: pedido2.id });
  await agir(dono, { acao: "checkout_mesa", numero: 2 }, 400);
  dados = await estado(dono);
  afirmar(dados.mesas.find((m) => m.numero === 2).estado === "aberta", "checkout legado sem formas nao fecha mesa com itens");
  dados = await agir(dono, { acao: "checkout_mesa", numero: 2, formas: [{ forma: "pix", valor_centavos: bebida.preco_centavos * 2 }] });
  afirmar(dados.mesas.find((m) => m.numero === 2).estado === "limpeza" && dados.pagamento?.total_centavos === bebida.preco_centavos * 2, "checkout legado com formas grava pagamento e fecha");
  afirmar(dados.financeiro.recentes.some((p) => p.id === dados.pagamento.id && p.forma === "pix"), "pagamento do checkout legado aparece no financeiro");
  await agir(dono, { acao: "liberar_mesa", numero: 2 });

  await agir(garcom, { acao: "abrir_mesa", numero: 3 });
  dados = await agir(garcom, { acao: "criar_pedido", numero: 3, itens: [{ item_id: bebida.id, quantidade: 1 }] });
  const pedido3 = dados.pedidos.find((p) => p.mesa_numero === 3);
  await agir(garcom, { acao: "entregar_pedido", pedido_id: pedido3.id });
  dados = await agir(garcom, { acao: "checkout_mesa", numero: 3, formas: [{ forma: "dinheiro", valor_centavos: bebida.preco_centavos, recebido_centavos: bebida.preco_centavos + 300 }] });
  afirmar(dados.mesas.find((m) => m.numero === 3).estado === "checkout", "garcom recebe na mesa e aguarda o caixa");
  dados = await agir(recepcao, { acao: "confirmar_checkout", numero: 3 });
  afirmar(dados.mesas.find((m) => m.numero === 3).estado === "limpeza" && dados.pagamento?.forma === "dinheiro" && dados.pagamento?.troco_centavos === 300, "confirmar com formas do garcom grava pagamento com troco");
  await agir(recepcao, { acao: "liberar_mesa", numero: 3 });

  dados = await agir(dono, { acao: "vincular_tablet", numero: 4 });
  const tabletToken = dados.tablet_token;
  afirmar(Boolean(tabletToken), "tablet vinculado para o checkout sem formas registradas");
  const tablet = async (corpo, esperado = 200) => {
    const r = await fetch(`${base}/api/tablet`, { method: "POST", headers: { "Content-Type": "application/json", "x-tablet-token": tabletToken }, body: JSON.stringify(corpo) });
    const corpoResposta = await r.json().catch(() => ({}));
    afirmar(r.status === esperado, `tablet ${corpo.acao} retornou ${r.status}${corpoResposta.erro ? `: ${corpoResposta.erro}` : ""}`);
    return corpoResposta;
  };
  await tablet({ acao: "abrir_mesa_cliente", nome: "Cliente Tablet", telefone: "48999998888" });
  await tablet({ acao: "criar_pedido", itens: [{ item_id: bebida.id, quantidade: 1 }] });
  await tablet({ acao: "fechar_conta" });
  await agir(recepcao, { acao: "confirmar_checkout", numero: 4 }, 400);
  dados = await estado(recepcao);
  afirmar(dados.mesas.find((m) => m.numero === 4).estado === "checkout", "confirmar sem formas registradas mantem a mesa aguardando o caixa");
  dados = await agir(recepcao, { acao: "confirmar_checkout", numero: 4, formas: [{ forma: "cartao_credito", valor_centavos: bebida.preco_centavos }] });
  afirmar(dados.mesas.find((m) => m.numero === 4).estado === "limpeza" && dados.pagamento?.forma === "cartao_credito", "confirmar com formas informadas grava pagamento");
  await agir(recepcao, { acao: "liberar_mesa", numero: 4 });

  await agir(garcom, { acao: "abrir_mesa", numero: 5 });
  dados = await agir(garcom, { acao: "mostrar_comanda", numero: 5, origem: "https://site-de-terceiro.example" });
  afirmar(dados.comanda.url === dados.comanda.caminho, "origem de terceiro nao entra no QR da comanda");
  afirmar(Boolean(dados.comanda.expira_em) && new Date(dados.comanda.expira_em).getTime() > Date.now(), "comanda aberta nasce com validade");
  const tokenComanda = dados.comanda.token;
  let publica = await fetch(`${base}/api/comanda/${tokenComanda}`);
  afirmar(publica.ok, "QR da comanda abre antes de vencer");
  await dormir(4600);
  publica = await fetch(`${base}/api/comanda/${tokenComanda}`);
  afirmar(publica.status === 410, "QR da comanda expira sem checkout");
  dados = await agir(garcom, { acao: "regenerar_comanda", numero: 5, origem: base });
  afirmar(dados.comanda.url.startsWith(base), "origem igual ao host entra no QR");
  publica = await fetch(`${base}/api/comanda/${dados.comanda.token}`);
  afirmar(publica.ok, "QR regenerado volta a abrir");
  await agir(garcom, { acao: "checkout_mesa", numero: 5 });
  dono.token = (await entrar("1000")).token;
  garcom.token = (await entrar("4001")).token;
  recepcao.token = (await entrar("2000")).token;

  const banco = new DatabaseSync(path.join(dadosDir, "codariafood.db"));
  const donoId = banco.prepare("SELECT id FROM usuarios WHERE papel='dono' ORDER BY id LIMIT 1").get().id;
  const antigo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
  const pedidoAntigo = banco.prepare("INSERT INTO pedidos(mesa_numero,garcom_id,estado,total_centavos,feito_em,entregue_em,entregue_por) VALUES(35,?,'entregue',100,?,?,?)").run(donoId, antigo, antigo, donoId);
  banco.exec("BEGIN");
  const inserirItem = banco.prepare("INSERT INTO pedido_itens(pedido_id,nome,preco_centavos,quantidade) VALUES(?,'Item historico',100,1)");
  for (let i = 0; i < 20000; i += 1) inserirItem.run(Number(pedidoAntigo.lastInsertRowid));
  const inserirUsuario = banco.prepare("INSERT INTO usuarios(nome,papel,pin_hash,ativo,criado_em,pin_padrao) VALUES(?,'garcom',?,1,?,0)");
  for (let i = 0; i < 30; i += 1) {
    const salt = randomBytes(16).toString("hex");
    inserirUsuario.run(`Equipe historica ${i}`, `${salt}:${scryptSync(`pin-${i}`, salt, 64).toString("hex")}`, antigo);
  }
  banco.exec("COMMIT");
  banco.close();
  const inicioEstado = Date.now();
  dados = await estado(dono);
  const duracaoEstado = Date.now() - inicioEstado;
  afirmar(duracaoEstado < 3000, `estado do dono com historico grande responde em ${duracaoEstado}ms sem scrypt em massa`);
  afirmar(dados.pins_padrao.length === 5, "marca de PIN padrao nao confunde equipe nova");

  dados = await agir(dono, { acao: "salvar_usuario", id: 0, nome: "Garcom Sessao", papel: "garcom", pin: "7777", ativo: true });
  const garcomSessao = dados.usuarios.find((u) => u.nome === "Garcom Sessao");
  const sessaoAntiga = await entrar("7777");
  await agir(dono, { acao: "salvar_usuario", id: garcomSessao.id, nome: "Garcom Sessao", papel: "garcom", pin: "7778", ativo: true });
  await estado(sessaoAntiga, 401);
  afirmar(true, "trocar o PIN derruba a sessao antiga daquele usuario");
  const sessaoNova = await entrar("7778");
  await estado(sessaoNova);

  const donoRenovacao = await entrar("1000");
  const tokenAntes = donoRenovacao.token;
  const expAntes = expToken(tokenAntes);
  await dormir(3400);
  dados = await estado(donoRenovacao);
  afirmar(donoRenovacao.token !== tokenAntes && expToken(donoRenovacao.token) > expAntes, "Bearer renova deslizando depois da metade da vida");
  const sair = await fetch(`${base}/api/login`, { method: "DELETE", headers: { Authorization: `Bearer ${donoRenovacao.token}` } });
  afirmar(sair.ok, "logout responde");
  await estado(donoRenovacao, 401);
  afirmar(true, "logout revoga o Bearer na hora");

  let ultimoStatus = 0;
  for (let i = 0; i < 31; i += 1) {
    const r = await fetch(`${base}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `203.0.113.${i}` },
      body: JSON.stringify({ usuario: "ataque@teste", senha: "errada" }),
    });
    ultimoStatus = r.status;
    await r.text();
  }
  afirmar(ultimoStatus === 429, "rotacionar X-Forwarded-For nao zera o limite de login");

  dados = await agir(dono, { acao: "salvar_config", config: { primeiro_uso_concluido: "sim" } });
  afirmar(dados.config.primeiro_uso_concluido === "sim", "primeiro uso conclui so no passo final ou no pular explicito");

  console.log(`\n${ok} verificacoes OK - auditoria pacote A`);
} finally {
  servidor.kill("SIGTERM");
  await dormir(500);
  servidor.kill("SIGKILL");
  rmSync(dadosDir, { recursive: true, force: true });
}
