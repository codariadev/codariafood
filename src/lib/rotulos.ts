export function tipoPorNumero(numero: number) {
  if (numero >= 901 && numero <= 910) return "balcao";
  if (numero >= 951 && numero <= 960) return "entrega";
  return "mesa";
}
export function nomeComanda(numero: number, tipo?: string | null, cliente?: string | null) {
  const t = tipo || tipoPorNumero(numero);
  const base = t === "balcao" ? `Balcão ${numero - 900}` : t === "entrega" ? `Entrega ${numero - 950}` : `Mesa ${numero}`;
  return cliente ? `${base} · ${cliente}` : base;
}
export function nomeDeComanda(mesa: any) {
  if (!mesa) return "";
  return nomeComanda(mesa.numero, mesa.tipo, mesa.cliente_nome);
}
export function aguardandoNome(tipo?: string | null) {
  return tipo === "mesa" || !tipo ? "Aguardando limpeza" : "Aguardando liberação";
}
export function estadoNome(estado: string, tipo?: string | null) {
  if (estado === "limpeza") return aguardandoNome(tipo);
  if (estado === "livre") return "Livre";
  if (estado === "aberta") return "Aberta";
  if (estado === "checkout") return "Checkout · aguardando caixa";
  return estado;
}
export function liberarBotao(tipo?: string | null) {
  return tipo === "mesa" || !tipo ? "Mesa limpa / Liberar" : "Liberar comanda";
}
export function liberadaMensagem(mesa: any) {
  return mesa?.tipo === "mesa" || !mesa?.tipo ? `${nomeDeComanda(mesa)} limpa e liberada` : `${nomeDeComanda(mesa)} liberada`;
}
export function abrirBotao(mesa: any) {
  if (mesa?.tipo === "entrega") return `Abrir ${nomeComanda(mesa.numero, mesa.tipo)}`;
  if (mesa?.tipo === "balcao") return `Abrir comanda de balcão ${mesa.numero - 900}`;
  return `Abrir mesa ${mesa?.numero}`;
}
export function referenciaComanda(numero: number, tipo?: string | null) {
  const t = tipo || tipoPorNumero(numero);
  return t === "balcao" ? `do balcão ${numero - 900}` : t === "entrega" ? `da entrega ${numero - 950}` : `da mesa ${numero}`;
}
export function estaComanda(tipo?: string | null) {
  return tipo === "balcao" ? "este balcão" : tipo === "entrega" ? "esta entrega" : "esta mesa";
}
