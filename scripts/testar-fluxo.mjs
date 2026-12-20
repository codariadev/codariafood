const base = process.env.CODARIAFOOD_URL || "http://localhost:3100";
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  console.log("ok -", mensagem);
}
async function entrar(pin) {
  const r = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
  const dados = await r.json();
  afirmar(r.ok, `login com PIN ${pin} (${dados.usuario?.nome || dados.erro})`);
  return { cookie: r.headers.get("set-cookie").split(";")[0], usuario: dados.usuario };
}
async function estado(cookie) {
  const r = await fetch(`${base}/api/estado`, { headers: { Cookie: cookie } });
  afirmar(r.ok, "carregar estado logado");
  return r.json();
}
async function agir(cookie, corpo, esperado = 200) {
  const r = await fetch(`${base}/api/acoes`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(corpo) });
  const dados = await r.json();
  afirmar(r.status === esperado, `${corpo.acao} retornou ${r.status}${dados.erro ? `: ${dados.erro}` : ""}`);
  return dados;
}
const dono = await entrar("1000");
let dados = await estado(dono.cookie);
afirmar(dados.areas.length === 2, "áreas interna e externa existem");
afirmar(dados.mesas.length === 35, "35 mesas de exemplo configuradas");
afirmar(dados.itens.length >= 5, "cardápio base existe");
await agir(dono.cookie, { acao: "salvar_config", config: { pagamento_modo: "caixa", repasse_modo: "quem_abriu", repasse_base: "mesa", repasse_percentual: "10", cooldown_minutos: "5", cooldown_teto_mesas: "6" } });
dados = await agir(dono.cookie, { acao: "salvar_item", id: 0, categoria_id: dados.categorias[0].id, nome: "Item de teste", preco_centavos: 1234, opcionais: "queijo", retiradas: "cebola" });
const itemTeste = dados.itens.find((i) => i.nome === "Item de teste");
afirmar(Boolean(itemTeste), "dono criou item no cardápio");
await agir(dono.cookie, { acao: "excluir_item", id: itemTeste.id });
const garcom = await entrar("4001");
await agir(garcom.cookie, { acao: "salvar_config", config: { pagamento_modo: "mesa" } }, 403);
await agir(garcom.cookie, { acao: "abrir_mesa", numero: 1 });
const garcom2 = await entrar("4002");
await agir(garcom2.cookie, { acao: "liberar_mesa", numero: 1 }, 403);
await agir(garcom.cookie, { acao: "liberar_mesa", numero: 1 });
const cozinha = await entrar("3000");
await agir(cozinha.cookie, { acao: "abrir_mesa", numero: 2 }, 403);
const recepcao = await entrar("2000");
await agir(recepcao.cookie, { acao: "abrir_mesa", numero: 2 });
await agir(recepcao.cookie, { acao: "liberar_mesa", numero: 2 });
const eventos = await fetch(`${base}/api/eventos`, { headers: { Cookie: dono.cookie } });
afirmar(eventos.ok && eventos.headers.get("content-type").includes("text/event-stream"), "canal local de notificação responde");
await eventos.body.cancel();
const xis = dados.itens.find((i) => i.nome === "Xis salada");
await agir(garcom.cookie, { acao: "abrir_mesa", numero: 3 });
let estadoGarcom = await agir(garcom.cookie, { acao: "criar_pedido", numero: 3, itens: [{ item_id: xis.id, quantidade: 2, opcionais: ["bacon"], retiradas: ["cebola"], observacao: "bem passado" }] });
const pedido = estadoGarcom.pedidos.find((p) => p.mesa_numero === 3);
afirmar(Boolean(pedido) && pedido.estado === "feito" && pedido.total_centavos === xis.preco_centavos * 2, "garçom lançou pedido com total congelado");
afirmar(pedido.itens[0].retiradas === "cebola" && pedido.itens[0].opcionais === "bacon", "opcionais e retiradas registrados");
await agir(garcom2.cookie, { acao: "criar_pedido", numero: 3, itens: [{ item_id: xis.id, quantidade: 1 }] }, 403);
await agir(garcom.cookie, { acao: "liberar_mesa", numero: 3 }, 400);
const estadoCozinha = await estado(cozinha.cookie);
afirmar(estadoCozinha.mesas.length === 0 && estadoCozinha.areas.length === 0, "cozinha não recebe mesas nem áreas");
afirmar(estadoCozinha.pedidos.some((p) => p.id === pedido.id), "cozinha vê o pedido na fila");
await agir(garcom.cookie, { acao: "iniciar_preparo", pedido_id: pedido.id }, 403);
await agir(cozinha.cookie, { acao: "finalizar_pedido", pedido_id: pedido.id }, 400);
let depoisPreparo = await agir(cozinha.cookie, { acao: "iniciar_preparo", pedido_id: pedido.id });
let naFila = depoisPreparo.pedidos.find((p) => p.id === pedido.id);
afirmar(naFila.estado === "preparo" && Boolean(naFila.preparo_em) && Boolean(naFila.preparo_por_nome), "preparo iniciado com marco e responsável");
let depoisPronto = await agir(cozinha.cookie, { acao: "finalizar_pedido", pedido_id: pedido.id });
naFila = depoisPronto.pedidos.find((p) => p.id === pedido.id);
afirmar(naFila.estado === "finalizado" && Boolean(naFila.finalizado_em), "pedido finalizado com marco de tempo");
estadoGarcom = await estado(garcom.cookie);
afirmar(estadoGarcom.pedidos.some((p) => p.id === pedido.id && p.estado === "finalizado"), "garçom vê pedido pronto");
let depoisEntrega = await agir(garcom.cookie, { acao: "entregar_pedido", pedido_id: pedido.id });
const entregue = depoisEntrega.pedidos.find((p) => p.id === pedido.id);
afirmar(entregue.estado === "entregue" && Boolean(entregue.entregue_em) && Boolean(entregue.entregue_por_nome), "entrega registrada com marco e responsável");
afirmar(Boolean(entregue.feito_em && entregue.preparo_em && entregue.finalizado_em && entregue.entregue_em), "quatro marcos de tempo completos");
await agir(garcom.cookie, { acao: "liberar_mesa", numero: 3 });
console.log("Fluxo das fatias 1 e 2 aprovado");
