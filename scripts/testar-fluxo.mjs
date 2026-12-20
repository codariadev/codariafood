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
await agir(garcom2.cookie, { acao: "checkout_mesa", numero: 1 }, 403);
await agir(garcom.cookie, { acao: "checkout_mesa", numero: 1 }, 403);
await agir(garcom.cookie, { acao: "liberar_mesa", numero: 1 }, 400);
const recepcao = await entrar("2000");
let estadoMesa1 = await agir(recepcao.cookie, { acao: "checkout_mesa", numero: 1 });
let mesa1 = estadoMesa1.mesas.find((m) => m.numero === 1);
afirmar(mesa1.estado === "limpeza" && Boolean(mesa1.checkout_por_nome && mesa1.checkout_em && mesa1.checkout_confirmado_em), "checkout no caixa vai para aguardando limpeza com registro");
await agir(garcom.cookie, { acao: "abrir_mesa", numero: 1 }, 400);
await agir(garcom.cookie, { acao: "criar_pedido", numero: 1, itens: [{ item_id: dados.itens[0].id, quantidade: 1 }] }, 400);
await agir(garcom2.cookie, { acao: "liberar_mesa", numero: 1 }, 403);
estadoMesa1 = await agir(garcom.cookie, { acao: "liberar_mesa", numero: 1 });
mesa1 = estadoMesa1.mesas.find((m) => m.numero === 1);
afirmar(mesa1.estado === "livre" && Boolean(mesa1.liberada_por_nome && mesa1.liberada_em), "mesa só libera após limpeza, com quem liberou e horário");
const cozinha = await entrar("3000");
await agir(cozinha.cookie, { acao: "abrir_mesa", numero: 2 }, 403);
await agir(recepcao.cookie, { acao: "abrir_mesa", numero: 2 });
await agir(recepcao.cookie, { acao: "checkout_mesa", numero: 2 });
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
await agir(garcom.cookie, { acao: "checkout_mesa", numero: 3 }, 403);
await agir(recepcao.cookie, { acao: "checkout_mesa", numero: 3 }, 400);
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
await agir(dono.cookie, { acao: "salvar_config", config: { pagamento_modo: "mesa", fechamento_garcom: "sim" } });
let estadoCheckout = await agir(garcom.cookie, { acao: "checkout_mesa", numero: 3 });
let mesa3 = estadoCheckout.mesas.find((m) => m.numero === 3);
afirmar(mesa3.estado === "checkout" && mesa3.checkout_total_centavos === xis.preco_centavos * 2 && Boolean(mesa3.checkout_por_nome && mesa3.checkout_em), "checkout do garçom registra total, quem fez e horário");
await agir(garcom.cookie, { acao: "criar_pedido", numero: 3, itens: [{ item_id: xis.id, quantidade: 1 }] }, 400);
await agir(garcom.cookie, { acao: "liberar_mesa", numero: 3 }, 400);
await agir(garcom.cookie, { acao: "confirmar_checkout", numero: 3 }, 403);
estadoCheckout = await agir(recepcao.cookie, { acao: "confirmar_checkout", numero: 3 });
mesa3 = estadoCheckout.mesas.find((m) => m.numero === 3);
afirmar(mesa3.estado === "limpeza" && Boolean(mesa3.checkout_confirmado_por_nome && mesa3.checkout_confirmado_em), "caixa confirma checkout e mesa aguarda limpeza");
await agir(recepcao.cookie, { acao: "abrir_mesa", numero: 3 }, 400);
await agir(garcom2.cookie, { acao: "liberar_mesa", numero: 3 }, 403);
estadoCheckout = await agir(garcom.cookie, { acao: "liberar_mesa", numero: 3 });
mesa3 = estadoCheckout.mesas.find((m) => m.numero === 3);
afirmar(mesa3.estado === "livre" && Boolean(mesa3.liberada_por_nome && mesa3.liberada_em), "liberação após limpeza registrada");
async function entrarRota(rota, pin, esperado = 200) {
  const r = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin, rota }) });
  const dados = await r.json();
  afirmar(r.status === esperado, `login /${rota} com PIN ${pin} retornou ${r.status}${dados.erro ? `: ${dados.erro}` : ""}`);
  return dados;
}
async function estadoRota(rota, token, esperado = 200) {
  const r = await fetch(`${base}/api/estado`, { headers: { "x-codariafood-rota": rota, Authorization: `Bearer ${token}` } });
  afirmar(r.status === esperado, `estado /${rota} retornou ${r.status}`);
  return r.json();
}
for (const rota of ["dono", "pdv", "cozinha", "garcom"]) {
  const pagina = await fetch(`${base}/${rota}`);
  afirmar(pagina.ok, `página /${rota} responde com flag de teste ligada`);
}
const sessaoDono = await entrarRota("dono", "1000");
const sessaoPdv = await entrarRota("pdv", "2000");
const sessaoCozinha = await entrarRota("cozinha", "3000");
const sessaoGarcom = await entrarRota("garcom", "4001");
const sessaoGarcom2 = await entrarRota("garcom", "4002");
afirmar(new Set([sessaoDono.token, sessaoPdv.token, sessaoCozinha.token, sessaoGarcom.token, sessaoGarcom2.token]).size === 5, "cinco sessões isoladas simultâneas");
afirmar((await estadoRota("dono", sessaoDono.token)).usuario.papel === "dono", "aba /dono segue dono");
afirmar((await estadoRota("pdv", sessaoPdv.token)).usuario.papel === "recepcionista", "aba /pdv segue recepção");
afirmar((await estadoRota("cozinha", sessaoCozinha.token)).mesas.length === 0, "aba /cozinha segue cozinha sem mesas");
afirmar((await estadoRota("garcom", sessaoGarcom.token)).usuario.nome === "Garçom 1", "aba /garcom segue garçom 1");
afirmar((await estadoRota("garcom", sessaoGarcom2.token)).usuario.nome === "Garçom 2", "segunda aba /garcom segue garçom 2 sem derrubar a primeira");
await estadoRota("cozinha", sessaoGarcom.token, 401);
await entrarRota("cozinha", "4001", 403);
await entrarRota("garcom", "3000", 403);
console.log("Fluxo das fatias 1 e 2 com checkout, limpeza e rotas de teste aprovado");
