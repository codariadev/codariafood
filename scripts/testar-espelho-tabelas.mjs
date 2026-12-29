import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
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

// CRM simulado: guarda snapshot (reserva) e aplica o espelho em tabelas
// (upsert por id, exclusao remove da leitura), como o banco dedicado.
let copiaGuardada = null;
const copiasGuardadas = [];
const espelhos = new Map();
const ordemEspelhos = [];
const espelhosRecebidos = [];
let recusarEspelho = false;
const nuvem = createServer((req, res) => {
  let corpo = "";
  req.on("data", (parte) => { corpo += parte; });
  req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    const chave = String(req.headers.authorization || "").replace("Bearer ", "");
    if (!["chave-a", "chave-b", "chave-c"].includes(chave)) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ erro: "chave de acesso invalida" }));
    }
    if (req.url === "/sincronia/enviar" && req.method === "POST") {
      const dados = JSON.parse(corpo || "{}");
      if (recusarEspelho && (dados.itens || []).some((i) => i.tipo === "espelho")) {
        res.statusCode = 500;
        return res.end(JSON.stringify({ erro: "espelho recusado no teste" }));
      }
      const aceitos = [];
      for (const item of dados.itens || []) {
        if (item.tipo === "snapshot") {
          copiaGuardada = { chave: item.chave, criado_em: item.criado_em, recebido_em: item.criado_em, instalacao: dados.instalacao, tamanho_bytes: Buffer.from(item.conteudo.conteudo_base64, "base64").length, destino: "dedicado", conteudo_base64: item.conteudo.conteudo_base64 };
          copiasGuardadas.push(copiaGuardada);
        }
        if (item.tipo === "espelho") {
          espelhosRecebidos.push(item);
          if (!espelhos.has(dados.instalacao)) { espelhos.set(dados.instalacao, { instalacao: dados.instalacao, gerado_em: "", tabelas: {} }); ordemEspelhos.push(dados.instalacao); }
          const guardado = espelhos.get(dados.instalacao);
          guardado.gerado_em = item.conteudo.gerado_em;
          for (const [tabela, parte] of Object.entries(item.conteudo.tabelas || {})) {
            if (!guardado.tabelas[tabela]) guardado.tabelas[tabela] = { linhas: new Map() };
            for (const linha of parte.linhas || []) guardado.tabelas[tabela].linhas.set(linha.id, linha);
            for (const id of parte.excluidos || []) guardado.tabelas[tabela].linhas.delete(id);
          }
        }
        aceitos.push(item.chave);
      }
      return res.end(JSON.stringify({ aceitos, destino: "dedicado" }));
    }
    if (req.url.startsWith("/sincronia/espelho")) {
      const pedinte = new URL(req.url, "http://x").searchParams.get("instalacao") || "";
      const candidata = [...ordemEspelhos].reverse().find((instalacao) => instalacao !== pedinte) || ordemEspelhos.at(-1);
      const guardado = candidata ? espelhos.get(candidata) : null;
      if (!guardado) { res.statusCode = 404; return res.end(JSON.stringify({ erro: "sem tabelas guardadas" })); }
      const tabelas = {};
      for (const [tabela, parte] of Object.entries(guardado.tabelas)) tabelas[tabela] = { linhas: [...parte.linhas.values()].sort((a, b) => a.id - b.id) };
      return res.end(JSON.stringify({ espelho: { instalacao: guardado.instalacao, gerado_em: guardado.gerado_em, tabelas } }));
    }
    if (req.url.startsWith("/sincronia/copias")) {
      const lista = copiasGuardadas.slice().reverse().map(({ conteudo_base64, ...resto }) => resto);
      return res.end(JSON.stringify({ copias: lista }));
    }
    if (req.url.startsWith("/sincronia/ultimo")) {
      if (!copiaGuardada) { res.statusCode = 404; return res.end(JSON.stringify({ erro: "sem copia" })); }
      return res.end(JSON.stringify({ snapshot: copiaGuardada }));
    }
    if (req.url === "/sincronia/versao") return res.end(JSON.stringify({ versao: "" }));
    if (req.url.startsWith("/assinatura")) return res.end(JSON.stringify({ assinatura: null }));
    if (req.url.startsWith("/sincronia/logs")) return res.end(JSON.stringify({ aceitos: [] }));
    res.statusCode = 404;
    return res.end(JSON.stringify({ erro: "rota desconhecida" }));
  });
});
await new Promise((resolve) => nuvem.listen(0, "127.0.0.1", resolve));
const enderecoNuvem = `http://127.0.0.1:${nuvem.address().port}`;

const baseTmp = mkdtempSync(path.join(tmpdir(), "food-espelho-"));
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
async function entrar(porta, pin, esperado = 200) {
  const r = await fetch(`http://127.0.0.1:${porta}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
  afirmar(r.status === esperado, `login pin ${pin} na porta ${porta} retornou ${r.status}`);
  return r.headers.get("set-cookie")?.split(";")[0] || "";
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
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  // Caixa A: equipe completa, mesa aberta com pedido em andamento e pagamento.
  const caixaA = await subir("caixa-a", 3221);
  const donoA = await entrar(3221, "1000");
  let estadoA = await estado(3221, donoA);
  await agir(3221, donoA, { acao: "salvar_usuario", id: 0, nome: "Garçom Espelho", papel: "garcom", pin: "4321", ativo: true });
  await agir(3221, donoA, { acao: "salvar_item", id: 0, categoria_id: estadoA.categorias[0].id, nome: "Prato do espelho", preco_centavos: 5432, opcionais: "", retiradas: "" });
  const xis = estadoA.itens.find((i) => i.nome === "Xis salada");
  const garcomA = await entrar(3221, "4001");
  await agir(3221, garcomA, { acao: "abrir_mesa", numero: 7 });
  await agir(3221, garcomA, { acao: "criar_pedido", numero: 7, itens: [{ item_id: xis.id, quantidade: 2 }] });
  await agir(3221, garcomA, { acao: "abrir_mesa", numero: 8 });
  const pedido8 = (await agir(3221, garcomA, { acao: "criar_pedido", numero: 8, itens: [{ item_id: xis.id, quantidade: 1 }] })).pedidos.find((p) => p.mesa_numero === 8);
  const cozinhaA = await entrar(3221, "3000");
  await agir(3221, cozinhaA, { acao: "iniciar_preparo", pedido_id: pedido8.id });
  await agir(3221, cozinhaA, { acao: "finalizar_pedido", pedido_id: pedido8.id });
  await agir(3221, garcomA, { acao: "entregar_pedido", pedido_id: pedido8.id });
  const recepcaoA = await entrar(3221, "2000");
  await agir(3221, recepcaoA, { acao: "finalizar_checkout_pdv", numero: 8, forma: "pix" });
  await agir(3221, garcomA, { acao: "liberar_mesa", numero: 8 });
  await vincular(3221, donoA, "chave-a", "mestre-a");
  await agir(3221, donoA, { acao: "sincronizar_agora" });
  afirmar(espelhosRecebidos.length >= 1, "caixa A enviou item espelho");
  const primeiroEspelho = espelhosRecebidos[0];
  afirmar(/^espelho:.+:\d+$/.test(primeiroEspelho.chave) && primeiroEspelho.conteudo.versao_estrutura === 2, "chave espelho:{instalacao}:{sequencia} e versao_estrutura 2");
  const tabelasA = [...espelhos.values()][0].tabelas;
  afirmar(tabelasA.usuarios.linhas.size >= 6 && [...tabelasA.usuarios.linhas.values()].some((u) => u.nome === "Garçom Espelho"), "espelho tem a equipe completa");
  afirmar(Object.values(tabelasA).every((t) => [...t.linhas.values()].every((l) => !("token_hash" in l))), "nenhuma linha do espelho leva token_hash");
  const garcomEspelhoLinha = [...tabelasA.usuarios.linhas.values()].find((u) => u.nome === "Garçom Espelho");
  afirmar(Boolean(garcomEspelhoLinha.pin_hash) && garcomEspelhoLinha.pin_hash.includes(":") && !garcomEspelhoLinha.pin_hash.includes("4321"), "login da equipe sobe com pin_hash, nunca o PIN em texto");
  afirmar([...tabelasA.mesas.linhas.values()].find((m) => m.numero === 7)?.estado === "aberta", "mesa 7 aberta esta no espelho");
  afirmar([...tabelasA.pedidos.linhas.values()].some((p) => p.mesa_numero === 7 && p.estado === "feito"), "pedido em andamento da mesa 7 esta no espelho");
  afirmar(tabelasA.pagamentos.linhas.size === 1, "pagamento esta no espelho");

  // Incremental: sem mudanca, nenhum espelho novo; exclusao vira excluidos.
  await esperar(3000);
  const recebidosAntes = espelhosRecebidos.length;
  await agir(3221, donoA, { acao: "sincronizar_agora" });
  afirmar(espelhosRecebidos.length === recebidosAntes, "sem mudanca, espelho nao reenvia linha");
  estadoA = await estado(3221, donoA);
  await agir(3221, donoA, { acao: "salvar_despesa", id: 0, descricao: "Despesa do espelho", valor_centavos: 999, vencimento: "2026-12-31" });
  await esperar(3500);
  const despesaEspelho = [...[...espelhos.values()][0].tabelas.despesas.linhas.values()].find((d) => d.descricao === "Despesa do espelho");
  afirmar(Boolean(despesaEspelho), "debounce apos acao enviou a despesa nova sem esperar 60s");
  await agir(3221, donoA, { acao: "excluir_despesa", id: despesaEspelho.id });
  await esperar(3500);
  afirmar(espelhosRecebidos.some((e) => (e.conteudo.tabelas.despesas?.excluidos || []).includes(despesaEspelho.id)), "exclusao de verdade subiu em excluidos");
  afirmar(![...espelhos.values()][0].tabelas.despesas.linhas.has(despesaEspelho.id), "CRM aplicou a exclusao do espelho");

  // Falha do espelho nao derruba eventos/snapshot.
  recusarEspelho = true;
  const copiasAntes = copiasGuardadas.length;
  await agir(3221, donoA, { acao: "salvar_item", id: 0, categoria_id: estadoA.categorias[0].id, nome: "Prato pos-falha", preco_centavos: 1111, opcionais: "", retiradas: "" });
  const envioComFalha = await agir(3221, donoA, { acao: "sincronizar_agora" });
  afirmar(copiasGuardadas.length > copiasAntes, "snapshot subiu mesmo com o espelho recusado");
  afirmar(envioComFalha.sincronia_resultado.pendentes >= 1, "espelho recusado ficou na fila");
  estadoA = await estado(3221, donoA);
  afirmar(Boolean(estadoA.sincronia.espelho_erro), "erro do espelho aparece no estado do dono");
  recusarEspelho = false;
  let envioRecuperado = await agir(3221, donoA, { acao: "sincronizar_agora" });
  for (let tentativa = 0; tentativa < 6 && envioRecuperado.sincronia_resultado.pendentes > 0; tentativa++) {
    await esperar(1500);
    envioRecuperado = await agir(3221, donoA, { acao: "sincronizar_agora" });
  }
  afirmar(envioRecuperado.sincronia_resultado.pendentes === 0, "espelho recuperado esvaziou a fila");
  afirmar([...[...espelhos.values()][0].tabelas.itens.linhas.values()].some((i) => i.nome === "Prato pos-falha"), "linha retida chegou ao espelho depois da falha");
  await parar(caixaA);

  // Caixa B novo: dono origem_crm local (como no vinculo real), restaura das tabelas.
  let caixaB = await subir("caixa-b", 3222);
  let donoB = await entrar(3222, "1000");
  const bancoB = new DatabaseSync(path.join(baseTmp, "caixa-b", "data", "codariafood.db"));
  bancoB.exec("PRAGMA busy_timeout=10000; UPDATE usuarios SET origem_crm=1, login='dono@teste' WHERE papel='dono'");
  bancoB.close();
  await vincular(3222, donoB, "chave-b", "mestre-b");
  const seguradoB = await agir(3222, donoB, { acao: "sincronizar_agora" });
  afirmar(seguradoB.sincronia_resultado.estado === "restauracao_disponivel", "caixa B segura o envio com copia guardada");
  const restauracaoB = await agir(3222, donoB, { acao: "restaurar_tabelas_nuvem", confirmou_restauracao: true, senha_mestre: "mestre-b" });
  afirmar(restauracaoB.restauracao.origem === "tabelas" && restauracaoB.restauracao.equipe_com_credencial >= 6, "restauracao pelas tabelas preparada, equipe com credencial");
  await parar(caixaB);
  caixaB = await subir("caixa-b", 3222);
  donoB = await entrar(3222, "1000");
  const estadoB = await estado(3222, donoB);
  afirmar(estadoB.usuarios.some((u) => u.nome === "Garçom Espelho") && estadoB.usuarios.length >= 6, "equipe completa voltou das tabelas");
  const mesa7B = estadoB.mesas.find((m) => m.numero === 7);
  afirmar(mesa7B.estado === "aberta" && mesa7B.pedidos_abertos >= 1, "mesa 7 voltou aberta com pedido em andamento");
  afirmar(estadoB.pedidos.some((p) => p.mesa_numero === 7 && p.itens.length >= 1), "itens do pedido da mesa 7 voltaram");
  afirmar(estadoB.financeiro.recentes.length === 1, "pagamento voltou das tabelas");
  afirmar(estadoB.config.primeiro_uso_concluido === "sim", "restauracao das tabelas nao pede primeiro uso de novo");
  await entrar(3222, "4321");
  afirmar(true, "garcom restaurado entra com o mesmo PIN, sem o dono redefinir");
  const envioB = await agir(3222, donoB, { acao: "sincronizar_agora" });
  afirmar(envioB.sincronia_resultado.estado === "sincronizado", "caixa B restaurado volta a sincronizar (snapshot reserva atualizado)");
  await parar(caixaB);

  // Caixa C: snapshot continua funcionando como reserva.
  let caixaC = await subir("caixa-c", 3223);
  let donoC = await entrar(3223, "1000");
  await vincular(3223, donoC, "chave-c", "mestre-c");
  await agir(3223, donoC, { acao: "restaurar_nuvem", confirmou_restauracao: true, senha_mestre: "mestre-c" });
  await parar(caixaC);
  caixaC = await subir("caixa-c", 3223);
  donoC = await entrar(3223, "1000");
  const estadoC = await estado(3223, donoC);
  afirmar(estadoC.usuarios.some((u) => u.nome === "Garçom Espelho"), "snapshot reserva continua restaurando a equipe");
  afirmar(estadoC.config.primeiro_uso_concluido === "sim", "snapshot reserva nao pede primeiro uso de novo");
  await parar(caixaC);

  console.log("Espelho em tabelas aprovado: emissor incremental, mesa aberta restaurada, equipe completa com a mesma credencial e snapshot reserva funcionando");
} finally {
  for (const processo of processos) await parar(processo);
  nuvem.close();
  rmSync(baseTmp, { recursive: true, force: true });
}
