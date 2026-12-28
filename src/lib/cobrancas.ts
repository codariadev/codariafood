import { STATUS_MENSALIDADE_NAO_PAGAVEL, competenciaValida, modoPagamentoValido, normalizarStatusMensalidade, vencimentoValido } from "@/lib/assinatura";

export type TipoCobranca = "mensalidade" | "implementacao" | "avulsa";
export type CobrancaLista = {
  referencia: string;
  tipo: TipoCobranca;
  descricao: string;
  competencia: string;
  vencimento: string;
  valor_centavos: number;
  multa_centavos: number;
  juros_centavos: number;
  status: string;
  pagavel: boolean;
  assinatura_ativa: boolean;
  link_pagamento: string;
  modo_pagamento: string;
  metodo: string;
  paga_em: string;
  repetida: boolean;
};

export const STATUS_COBRANCA_PAGA = ["paga", "paga_externa"];
export const STATUS_COBRANCA_ENCERRADA = ["substituida", "cancelada", "encerrada"];

function texto(valor: unknown, max: number) {
  return String(valor ?? "").trim().slice(0, max);
}
function centavos(...valores: unknown[]) {
  for (const valor of valores) {
    if (valor === undefined || valor === null || valor === "") continue;
    const numero = Number(valor);
    if (Number.isFinite(numero)) return Math.max(0, Math.round(numero));
  }
  return 0;
}
function centavosDeReais(valor: unknown) {
  if (valor === undefined || valor === null || valor === "") return 0;
  const numero = Number(valor);
  return Number.isFinite(numero) ? Math.max(0, Math.round(numero * 100)) : 0;
}
export function linkPagamentoValido(link: string) {
  if (/^https:\/\/[^\s]+$/.test(link)) return true;
  try {
    const url = new URL(link);
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch { return false; }
}
export function normalizarTipoCobranca(valor: unknown): TipoCobranca {
  const tipo = texto(valor, 40).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s-]+/g, "_");
  if (["implementacao", "implantacao", "implementation", "setup", "entrada", "entrega"].includes(tipo)) return "implementacao";
  if (["avulsa", "avulso", "extra", "excecao"].includes(tipo)) return "avulsa";
  return "mensalidade";
}
function descricaoPadrao(tipo: TipoCobranca, competencia: string) {
  if (tipo === "implementacao") return "Implementação";
  if (tipo === "avulsa") return "Cobrança avulsa";
  return competencia ? `Mensalidade ${competencia.split("-").reverse().join("/")}` : "Mensalidade";
}
export function normalizarCobrancaLista(bruta: any): CobrancaLista | null {
  if (!bruta || typeof bruta !== "object") return null;
  const referencia = texto(bruta.referencia ?? bruta.reference ?? bruta.id, 80);
  if (!referencia) return null;
  const tipo = normalizarTipoCobranca(bruta.tipo ?? bruta.kind ?? bruta.type);
  const competenciaBruta = competenciaValida(bruta.competencia ?? bruta.competence) || competenciaValida(bruta.vencimento ?? bruta.dueDate ?? bruta.data_vencimento);
  const competencia = tipo === "mensalidade" ? competenciaBruta : competenciaValida(bruta.competencia ?? bruta.competence);
  const vencimento = vencimentoValido(bruta.vencimento ?? bruta.dueDate ?? bruta.data_vencimento ?? bruta.vence_em);
  const status = normalizarStatusMensalidade(bruta.mensalidade_status ?? bruta.status ?? "", { assinaturaAtiva: bruta.assinatura_ativa, modoPagamento: bruta.modo_pagamento });
  const assinaturaAtiva = status === "assinatura_ativa";
  const pagavel = !STATUS_MENSALIDADE_NAO_PAGAVEL.includes(status) && bruta.pagavel !== false && bruta.payable !== false;
  const link = pagavel ? texto(bruta.link_pagamento ?? bruta.linkPagamento ?? bruta.link, 500) : "";
  const pagaEmBruta = texto(bruta.paga_em ?? bruta.pago_em ?? bruta.paidAt ?? bruta.data_pagamento, 30);
  return {
    referencia,
    tipo,
    descricao: texto(bruta.descricao ?? bruta.description ?? bruta.nome, 160) || descricaoPadrao(tipo, competencia),
    competencia,
    vencimento,
    valor_centavos: centavos(bruta.valor_centavos, bruta.amountCents, bruta.valor_total_centavos) || centavosDeReais(bruta.valor ?? bruta.amount),
    multa_centavos: tipo === "implementacao" ? 0 : centavos(bruta.multa_centavos, bruta.multa),
    juros_centavos: tipo === "implementacao" ? 0 : centavos(bruta.juros_centavos, bruta.juros),
    status,
    pagavel,
    assinatura_ativa: assinaturaAtiva,
    link_pagamento: linkPagamentoValido(link) ? link : "",
    modo_pagamento: modoPagamentoValido(bruta.modo_pagamento ?? bruta.modoPagamento),
    metodo: texto(bruta.metodo ?? bruta.method, 20) || "ambos",
    paga_em: STATUS_COBRANCA_PAGA.includes(status) ? vencimentoValido(pagaEmBruta) || pagaEmBruta.slice(0, 10) : "",
    repetida: bruta.repetida === true,
  };
}
export function extrairListaCobrancas(dados: any): CobrancaLista[] | null {
  const bruta = Array.isArray(dados) ? dados : dados?.cobrancas ?? dados?.lista ?? dados?.itens ?? dados?.items;
  if (!Array.isArray(bruta)) return null;
  const porReferencia = new Map<string, CobrancaLista>();
  for (const item of bruta.slice(0, 200)) {
    const cobranca = normalizarCobrancaLista(item);
    if (cobranca) porReferencia.set(cobranca.referencia, cobranca);
  }
  return [...porReferencia.values()].slice(0, 80);
}
export function cobrancaPendente(cobranca: CobrancaLista) {
  return !STATUS_COBRANCA_PAGA.includes(cobranca.status) && !STATUS_COBRANCA_ENCERRADA.includes(cobranca.status);
}
export function cobrancaPaga(cobranca: CobrancaLista) {
  return STATUS_COBRANCA_PAGA.includes(cobranca.status);
}
