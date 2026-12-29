const base = process.env.CODARIAFOOD_URL || "http://localhost:3100";
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  console.log("ok -", mensagem);
}
async function entrar(pin) {
  const r = await fetch(`${base}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
  const dados = await r.json();
  afirmar(r.ok, `login PIN ${pin}`);
  return r.headers.get("set-cookie").split(";")[0];
}
async function agir(cookie, corpo, esperado = 200) {
  const r = await fetch(`${base}/api/acoes`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(corpo) });
  const dados = await r.json();
  afirmar(r.status === esperado, `${corpo.acao} -> ${r.status}${dados.erro ? `: ${dados.erro}` : ""}`);
  return dados;
}
const dono = await entrar("1000");
const garcom = await entrar("4001");
const recepcao = await entrar("2000");

// Modo caixa: garçom não faz checkout
await agir(dono, { acao: "salvar_config", config: { pagamento_modo: "caixa", fechamento_garcom: "nao" } });
await agir(garcom, { acao: "abrir_mesa", numero: 7 });
await agir(garcom, { acao: "checkout_mesa", numero: 7 }, 403);
console.log("ok - modo caixa bloqueia checkout do garçom");

// Pagamento na mesa + só caixa fecha: garçom recebe, mesa aguarda caixa fechar
await agir(dono, { acao: "salvar_config", config: { pagamento_modo: "mesa", fechamento_garcom: "nao" } });
let dados = await agir(garcom, { acao: "checkout_mesa", numero: 7 });
let mesa = dados.mesas.find((m) => m.numero === 7);
afirmar(mesa.estado === "checkout", "garçom recebeu na mesa e mesa aguarda o caixa fechar");
afirmar(dados.config.pagamento_modo === "mesa" && dados.config.fechamento_garcom === "nao", "config refletida no estado do garçom");
await agir(garcom, { acao: "confirmar_checkout", numero: 7 }, 403);
await agir(garcom, { acao: "liberar_mesa", numero: 7 }, 400);
dados = await agir(recepcao, { acao: "confirmar_checkout", numero: 7 });
mesa = dados.mesas.find((m) => m.numero === 7);
afirmar(mesa.estado === "limpeza", "caixa fechou depois do recebimento na mesa");
await agir(garcom, { acao: "liberar_mesa", numero: 7 });

// Pagamento na mesa + garçom fecha: checkout direto do garçom
await agir(dono, { acao: "salvar_config", config: { pagamento_modo: "mesa", fechamento_garcom: "sim" } });
await agir(garcom, { acao: "abrir_mesa", numero: 7 });
dados = await agir(garcom, { acao: "checkout_mesa", numero: 7 });
mesa = dados.mesas.find((m) => m.numero === 7);
afirmar(mesa.estado === "checkout", "modo garçom fecha: checkout do garçom registrado");
dados = await agir(recepcao, { acao: "confirmar_checkout", numero: 7 });
await agir(garcom, { acao: "liberar_mesa", numero: 7 });
console.log("PAGAMENTO GARCOM OK");
