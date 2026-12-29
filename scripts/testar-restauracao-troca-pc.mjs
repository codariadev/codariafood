import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const standalone = path.join(raiz, ".next", "standalone");
if (!existsSync(path.join(standalone, "server.js"))) {
  console.error("Rode npm run build antes: falta .next/standalone/server.js");
  process.exit(1);
}

function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  console.log("ok -", mensagem);
}

// Nuvem simulada: guarda todas as copias, como o CRM (PR leads-crm#50).
let copiaGuardada = null;
const copiasGuardadas = [];
const envios = [];
const consultasUltimo = [];
const nuvem = createServer((req, res) => {
  let corpo = "";
  req.on("data", (parte) => { corpo += parte; });
  req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    const chave = String(req.headers.authorization || "").replace("Bearer ", "");
    if (!["chave-pc-antigo", "chave-pc-novo", "chave-pc-zero", "chave-pc-sem-copia"].includes(chave)) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ erro: "chave de acesso invalida" }));
    }
    if (req.url === "/sincronia/enviar" && req.method === "POST") {
      const dados = JSON.parse(corpo || "{}");
      envios.push({ chave, instalacao: dados.instalacao, itens: (dados.itens || []).map((i) => i.chave) });
      const aceitos = [];
      for (const item of dados.itens || []) {
        if (item.tipo === "snapshot") {
          const datas = ["2026-12-20T12:00:00.000Z", "2026-12-28T12:00:00.000Z"];
          copiaGuardada = { chave: item.chave, criado_em: datas[copiasGuardadas.length] || item.criado_em, recebido_em: item.criado_em, instalacao: dados.instalacao, tamanho_bytes: Buffer.from(item.conteudo.conteudo_base64, "base64").length, destino: "dedicado", conteudo_base64: item.conteudo.conteudo_base64 };
          copiasGuardadas.push(copiaGuardada);
        }
        aceitos.push(item.chave);
      }
      return res.end(JSON.stringify({ aceitos, destino: "dedicado" }));
    }
    if (req.url.startsWith("/sincronia/copias")) {
      if (chave === "chave-pc-sem-copia") { res.statusCode = 404; return res.end(JSON.stringify({ erro: "rota desconhecida" })); }
      const instalacaoPedinte = new URL(req.url, "http://x").searchParams.get("instalacao") || "";
      consultasUltimo.push({ chave, instalacao: instalacaoPedinte, copia: "" });
      const lista = copiasGuardadas.slice().reverse().map(({ conteudo_base64, ...resto }) => resto);
      if (chave === "chave-pc-novo" && lista.length) lista.unshift({ chave: `snapshot:${instalacaoPedinte}:deste-computador`, criado_em: "2026-12-29T12:00:00.000Z", recebido_em: "2026-12-29T12:00:00.000Z", instalacao: instalacaoPedinte, tamanho_bytes: 123456, destino: "dedicado" });
      return res.end(JSON.stringify({ copias: lista }));
    }
    if (req.url.startsWith("/sincronia/ultimo")) {
      const params = new URL(req.url, "http://x").searchParams;
      consultasUltimo.push({ chave, instalacao: params.get("instalacao"), copia: params.get("chave") || "" });
      if (chave === "chave-pc-sem-copia" || !copiasGuardadas.length) { res.statusCode = 404; return res.end(JSON.stringify({ erro: "Ainda nao ha copia guardada na nuvem para este restaurante." })); }
      const escolhida = params.get("chave") ? copiasGuardadas.find((c) => c.chave === params.get("chave")) : copiaGuardada;
      if (!escolhida) { res.statusCode = 404; return res.end(JSON.stringify({ erro: "A copia escolhida nao foi encontrada na nuvem." })); }
      return res.end(JSON.stringify({ snapshot: escolhida }));
    }
    if (req.url === "/sincronia/versao") return res.end(JSON.stringify({ versao: "" }));
    if (req.url.startsWith("/assinatura")) return res.end(JSON.stringify({ assinatura: null }));
    res.statusCode = 404;
    return res.end(JSON.stringify({ erro: "rota desconhecida" }));
  });
});
await new Promise((resolve) => nuvem.listen(0, "127.0.0.1", resolve));
const enderecoNuvem = `http://127.0.0.1:${nuvem.address().port}`;

const baseTmp = mkdtempSync(path.join(tmpdir(), "food-troca-pc-"));
const processos = [];
async function subir(nome, porta) {
  const pasta = path.join(baseTmp, nome);
  if (!existsSync(path.join(pasta, "server.js"))) {
    cpSync(standalone, pasta, { recursive: true });
    rmSync(path.join(pasta, "data"), { recursive: true, force: true });
  }
  const processo = spawn(process.execPath, [path.join(pasta, "server.js")], {
    cwd: pasta,
    env: { ...process.env, PORT: String(porta), HOSTNAME: "127.0.0.1", CODARIAFOOD_DEMO: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  processos.push(processo);
  let saida = "";
  processo.stdout.on("data", (d) => { saida += d; });
  processo.stderr.on("data", (d) => { saida += d; });
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    if (processo.exitCode !== null) throw new Error(`servidor ${nome} caiu: ${saida.slice(-500)}`);
    try {
      const r = await fetch(`http://127.0.0.1:${porta}/api/estado`);
      if (r.status === 401 || r.ok) return processo;
    } catch { }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`servidor ${nome} nao subiu: ${saida.slice(-500)}`);
}
async function parar(processo) {
  if (!processo || processo.exitCode !== null) return;
  processo.kill("SIGTERM");
  await Promise.race([new Promise((resolve) => processo.once("exit", resolve)), new Promise((resolve) => setTimeout(resolve, 5000))]);
  if (processo.exitCode === null) processo.kill("SIGKILL");
}
async function entrar(porta) {
  const r = await fetch(`http://127.0.0.1:${porta}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin: "1000" }) });
  const dados = await r.json();
  afirmar(r.ok, `dono entrou no caixa da porta ${porta}`);
  return r.headers.get("set-cookie").split(";")[0];
}
async function agir(porta, cookie, corpo, esperado = 200) {
  const r = await fetch(`http://127.0.0.1:${porta}/api/acoes`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(corpo) });
  const dados = await r.json();
  afirmar(r.status === esperado, `${corpo.acao} retornou ${r.status}${dados.erro ? `: ${dados.erro}` : ""}`);
  return dados;
}
async function estado(porta, cookie) {
  const r = await fetch(`http://127.0.0.1:${porta}/api/estado`, { headers: { Cookie: cookie } });
  afirmar(r.ok, "estado carregado");
  return r.json();
}
async function vincular(porta, cookie, chave, senhaMestre) {
  await agir(porta, cookie, { acao: "salvar_config", config: { sincronia_ativa: "sim", sincronia_endereco: enderecoNuvem, sincronia_chave: chave }, nova_senha_mestre: senhaMestre });
}

try {
  // PC antigo: opera, vincula e guarda a copia na nuvem.
  const pcAntigo = await subir("pc-antigo", 3211);
  const donoAntigo = await entrar(3211);
  const estadoAntigo = await estado(3211, donoAntigo);
  await agir(3211, donoAntigo, { acao: "salvar_config", config: { nome_estabelecimento: "Restaurante da copia", primeiro_uso_concluido: "nao", taxa_entrega_centavos: "700" } });
  await agir(3211, donoAntigo, { acao: "salvar_item", id: 0, categoria_id: estadoAntigo.categorias[0].id, nome: "Prato da copia escolhida", preco_centavos: 4321, opcionais: "", retiradas: "" });
  await vincular(3211, donoAntigo, "chave-pc-antigo", "mestre-pc-antigo");
  const envioAntigo = await agir(3211, donoAntigo, { acao: "sincronizar_agora" });
  afirmar(envioAntigo.sincronia_resultado.estado === "sincronizado" && copiaGuardada, "PC antigo guardou a primeira copia na nuvem");
  const chaveCopiaEscolhida = copiaGuardada.chave;
  await agir(3211, donoAntigo, { acao: "salvar_item", id: 0, categoria_id: estadoAntigo.categorias[0].id, nome: "Prato da copia recente", preco_centavos: 8765, opcionais: "", retiradas: "" });
  await agir(3211, donoAntigo, { acao: "sincronizar_agora" });
  const chaveCopiaRecente = copiaGuardada.chave;
  afirmar(chaveCopiaRecente !== chaveCopiaEscolhida && copiasGuardadas.length === 2, "PC antigo guardou uma segunda copia, mais recente");
  const instalacaoAntiga = envios.at(-1).instalacao;
  await parar(pcAntigo);

  // PC novo: vincula com chave nova; o snapshot vazio nao pode subir.
  let pcNovo = await subir("pc-novo", 3212);
  let donoNovo = await entrar(3212);
  await vincular(3212, donoNovo, "chave-pc-novo", "mestre-pc-novo");
  const enviosAntes = envios.length;
  const segurado = await agir(3212, donoNovo, { acao: "sincronizar_agora" });
  afirmar(segurado.sincronia_resultado.estado === "restauracao_disponivel", "caixa novo segura o envio e oferece a restauracao");
  afirmar(envios.length === enviosAntes && copiaGuardada.chave === chaveCopiaRecente, "snapshot vazio nao sobrescreveu a ultima copia guardada");
  const estadoNovo = await estado(3212, donoNovo);
  afirmar(estadoNovo.sincronia.restauracao_disponivel === true && estadoNovo.sincronia.restauracao_aguardando === true, "tela do dono mostra a copia esperando decisao");
  const lista = await agir(3212, donoNovo, { acao: "listar_copias_nuvem" });
  const copias = lista.copias_nuvem;
  afirmar(copias.length === 3 && copias[0].deste_computador === true, "lista traz a copia deste computador e as de outro");
  afirmar(copias.every((c) => c.criado_em && c.instalacao && c.tamanho_bytes > 0), "cada copia lista data, instalacao e tamanho");
  const preSelecionada = copias.find((c) => !c.deste_computador);
  afirmar(preSelecionada.chave === chaveCopiaRecente, "pre-selecao e a copia mais recente de outro computador, nao a deste");
  const instalacaoNova = consultasUltimo.at(-1).instalacao;
  afirmar(instalacaoNova && instalacaoNova !== instalacaoAntiga, "instalacao do PC novo e outra, como numa troca de verdade");

  // Restaura a copia ESCOLHIDA (a antiga, nao a recente) e reinicia.
  const restauracao = await agir(3212, donoNovo, { acao: "restaurar_nuvem", confirmou_restauracao: true, senha_mestre: "mestre-pc-novo", copia_chave: chaveCopiaEscolhida });
  afirmar(restauracao.restauracao.chave === chaveCopiaEscolhida, "restauracao baixou a copia escolhida, nao a mais recente");
  const estadoPendente = await estado(3212, donoNovo);
  afirmar(estadoPendente.sincronia.restauracao_pendente === true, "antes de reiniciar, estado avisa restauracao pendente para nao abrir o primeiro uso");
  await parar(pcNovo);
  pcNovo = await subir("pc-novo", 3212);
  donoNovo = await entrar(3212);
  const estadoRestaurado = await estado(3212, donoNovo);
  afirmar(estadoRestaurado.itens.some((i) => i.nome === "Prato da copia escolhida") && !estadoRestaurado.itens.some((i) => i.nome === "Prato da copia recente"), "restauracao trouxe os dados da copia escolhida, sem o prato da copia recente");
  afirmar(!estadoRestaurado.sincronia.restauracao_disponivel, "depois de restaurar nao fica decisao pendente");
  afirmar(estadoRestaurado.config.nome_estabelecimento === "Restaurante da copia" && estadoRestaurado.config.taxa_entrega_centavos === "700", "restauracao trouxe nome e configuracoes da copia");
  afirmar(estadoRestaurado.config.primeiro_uso_concluido === "sim", "restauracao nao pede primeiro uso de novo");
  const envioRestaurado = await agir(3212, donoNovo, { acao: "sincronizar_agora" });
  afirmar(envioRestaurado.sincronia_resultado.estado === "sincronizado", "caixa restaurado volta a sincronizar");
  afirmar(envios.at(-1).chave === "chave-pc-novo", "sincronia usa a chave nova, nao a revogada que veio na copia");
  afirmar(envios.at(-1).instalacao === instalacaoNova, "sincronia usa a instalacao nova, nao a do PC antigo");
  await parar(pcNovo);

  // Comecar do zero: decisao explicita libera o envio deste caixa.
  const pcZero = await subir("pc-zero", 3213);
  const donoZero = await entrar(3213);
  await vincular(3213, donoZero, "chave-pc-zero", "mestre-pc-zero");
  const seguradoZero = await agir(3213, donoZero, { acao: "sincronizar_agora" });
  afirmar(seguradoZero.sincronia_resultado.estado === "restauracao_disponivel", "outro caixa novo tambem segura o envio");
  await agir(3213, donoZero, { acao: "sincronia_comecar_do_zero", confirmou_comecar_do_zero: true, senha_mestre: "errada" }, 403);
  await agir(3213, donoZero, { acao: "sincronia_comecar_do_zero", confirmou_comecar_do_zero: true, senha_mestre: "mestre-pc-zero" });
  const envioZero = await agir(3213, donoZero, { acao: "sincronizar_agora" });
  afirmar(envioZero.sincronia_resultado.estado === "sincronizado" && copiaGuardada.chave !== chaveCopiaRecente, "comecar do zero confirmado libera a copia deste caixa");
  await parar(pcZero);

  // Sem copia nenhuma e CRM antigo sem rota de copias: decide sozinho.
  const pcSemCopia = await subir("pc-sem-copia", 3214);
  const donoSemCopia = await entrar(3214);
  await vincular(3214, donoSemCopia, "chave-pc-sem-copia", "mestre-pc-sem-copia");
  const envioSemCopia = await agir(3214, donoSemCopia, { acao: "sincronizar_agora" });
  afirmar(envioSemCopia.sincronia_resultado.estado === "sincronizado", "caixa novo sem copia guardada nao fica preso aguardando restauracao");
  const estadoSemCopia = await estado(3214, donoSemCopia);
  afirmar(!estadoSemCopia.sincronia.restauracao_aguardando, "sem copia, a decisao fica decidida e o primeiro uso pode aparecer");
  await parar(pcSemCopia);

  console.log("Troca de PC aprovada: snapshot vazio segurado, restauracao preserva chave/instalacao novas e comecar do zero e decisao explicita");
} finally {
  for (const processo of processos) await parar(processo);
  nuvem.close();
  rmSync(baseTmp, { recursive: true, force: true });
}
