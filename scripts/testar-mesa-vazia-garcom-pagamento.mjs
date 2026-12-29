const base = process.env.CODARIAFOOD_URL || "http://localhost:3100";
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  console.log("ok -", mensagem);
}
async function entrar(pin) {
  const r = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
  afirmar(r.ok, `login PIN ${pin}`);
  return r.headers.get("set-cookie").split(";")[0];
}
async function agir(cookie, corpo, esperado = 200) {
  const r = await fetch(`${base}/api/acoes`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(corpo) });
  const dados = await r.json().catch(() => ({}));
  afirmar(r.status === esperado, `${corpo.acao} -> ${r.status}${dados.erro ? `: ${dados.erro}` : ""}`);
  return dados;
}
async function estado(cookie) {
  const r = await fetch(`${base}/api/estado`, { headers: { Cookie: cookie } });
  afirmar(r.ok, "estado responde com a sessao");
  return r.json();
}
const dono = await entrar("1000");
const garcom = await entrar("4001");
const recepcao = await entrar("2000");
const cozinha = await entrar("3000");
let dados = await estado(dono);
if (!dados.categorias.length) dados = await agir(dono, { acao: "salvar_categoria", nome: "Teste" });
dados = await agir(dono, { acao: "salvar_item", id: 0, categoria_id: dados.categorias[0].id, nome: "Item mesa vazia teste", preco_centavos: 2000, opcionais: "", retiradas: "" });
const item = dados.itens.find((i) => i.nome === "Item mesa vazia teste");
afirmar(item, "item de teste criado");

async function mesaComItemEntregue(numero) {
  await agir(garcom, { acao: "abrir_mesa", numero });
  let d = await agir(garcom, { acao: "criar_pedido", numero, itens: [{ item_id: item.id, quantidade: 1 }] });
  const pedido = d.pedidos.filter((p) => p.mesa_numero === numero).at(-1);
  await agir(cozinha, { acao: "iniciar_preparo", pedido_id: pedido.id });
  await agir(cozinha, { acao: "finalizar_pedido", pedido_id: pedido.id });
  await agir(garcom, { acao: "entregar_pedido", pedido_id: pedido.id });
}

// Mesa sem itens fecha e volta livre (garcom e caixa), sem pagamento
await agir(dono, { acao: "salvar_config", config: { pagamento_modo: "caixa", fechamento_garcom: "nao" } });
await agir(garcom, { acao: "abrir_mesa", numero: 8 });
dados = await agir(garcom, { acao: "checkout_mesa", numero: 8, formas: [] });
afirmar(dados.mesas.find((m) => m.numero === 8).estado === "livre", "garcom fecha mesa sem itens e ela volta livre");
await agir(recepcao, { acao: "abrir_mesa", numero: 9 });
dados = await agir(recepcao, { acao: "finalizar_checkout_pdv", numero: 9, formas: [] });
afirmar(dados.mesas.find((m) => m.numero === 9).estado === "livre", "caixa fecha mesa sem itens e ela volta livre");
afirmar(dados.pagamento.forma === "sem_pagamento" && dados.pagamento.total_centavos === 0, "fechamento vazio sem pagamento");

// Modo caixa: garcom nao faz checkout com itens
await mesaComItemEntregue(7);
await agir(garcom, { acao: "checkout_mesa", numero: 7, formas: [{ forma: "pix", valor_centavos: 2000 }] }, 403);

// Pagamento na mesa: garcom informa modo igual ao PDV; sem forma, recusa
await agir(dono, { acao: "salvar_config", config: { pagamento_modo: "mesa", fechamento_garcom: "nao" } });
await agir(garcom, { acao: "checkout_mesa", numero: 7 }, 400);
dados = await agir(garcom, { acao: "checkout_mesa", numero: 7, formas: [{ forma: "pix", valor_centavos: 2000 }] });
let mesa = dados.mesas.find((m) => m.numero === 7);
afirmar(mesa.estado === "checkout" && mesa.checkout_formas?.[0]?.forma === "pix", "garcom recebeu no Pix e forma ficou para o caixa conferir");
dados = await estado(recepcao);
mesa = dados.mesas.find((m) => m.numero === 7);
afirmar(mesa.checkout_formas?.[0]?.valor_centavos === 2000, "caixa ve a forma e o valor informados pelo garcom");
dados = await agir(recepcao, { acao: "finalizar_checkout_pdv", numero: 7, formas: mesa.checkout_formas });
afirmar(dados.mesas.find((m) => m.numero === 7).estado === "limpeza", "sem dinheiro: caixa confere e confirma");
await agir(garcom, { acao: "liberar_mesa", numero: 7 });

// Dinheiro: garcom informa recebido/troco; caixa informa o entregue e a diferenca fica registrada
await mesaComItemEntregue(7);
dados = await agir(garcom, { acao: "checkout_mesa", numero: 7, formas: [{ forma: "dinheiro", valor_centavos: 2000, recebido_centavos: 5000 }] });
mesa = dados.mesas.find((m) => m.numero === 7);
afirmar(mesa.checkout_formas?.[0]?.recebido_centavos === 5000, "garcom informou recebido em dinheiro");
dados = await agir(recepcao, { acao: "finalizar_checkout_pdv", numero: 7, formas: [{ forma: "dinheiro", valor_centavos: 2000, recebido_centavos: 1500 }] });
afirmar(dados.pagamento.troco_centavos === -500, "caixa confirmou com diferenca de 500 centavos registrada");
await agir(garcom, { acao: "liberar_mesa", numero: 7 });

// Area desligada: mesa fantasma nao abre nem para garcom nem caixa
dados = await estado(dono);
const externa = dados.areas.find((a) => a.nome === "Externa");
const interna = dados.areas.find((a) => a.nome === "Interna");
if (externa && interna) {
  await agir(dono, { acao: "salvar_area", id: externa.id, nome: "Externa", numero_inicial: externa.numero_inicial, quantidade: externa.quantidade, ativa: false });
  dados = await estado(garcom);
  const fantasma = dados.mesas.find((m) => m.area_id === externa.id && m.tipo === "mesa");
  afirmar(fantasma && fantasma.area_ativa === 0, "mesa de area desligada marcada como inativa no estado do garcom");
  await agir(garcom, { acao: "abrir_mesa", numero: fantasma.numero }, 400);
  await agir(recepcao, { acao: "abrir_mesa", numero: fantasma.numero }, 400);
  await agir(dono, { acao: "salvar_area", id: externa.id, nome: "Externa", numero_inicial: externa.numero_inicial, quantidade: 0, ativa: false });
  dados = await estado(garcom);
  afirmar(!dados.mesas.some((m) => m.area_id === externa.id), "area com quantidade 0 nao gera nenhuma mesa (sem mesa fantasma)");
  const caixa = await estado(recepcao);
  const contar = (d) => d.mesas.filter((m) => m.tipo === "mesa" && m.area_ativa !== 0).length;
  afirmar(contar(dados) === contar(caixa), `caixa e garcom contam as mesmas mesas (${contar(caixa)})`);
  await agir(dono, { acao: "salvar_area", id: externa.id, nome: "Externa", numero_inicial: externa.numero_inicial, quantidade: externa.quantidade, ativa: true });
}
console.log("MESA VAZIA + PAGAMENTO GARCOM OK");
