import { configValor, db, registrar } from "@/lib/db";

export type EstadoAssinatura = "nao_configurada" | "em_dia" | "vencendo" | "atrasada" | "suspensa" | "cancelada";
export const STATUS_MENSALIDADE_NAO_PAGAVEL = ["paga", "paga_externa", "assinatura_ativa", "substituida", "cancelada", "encerrada"];
export const STATUS_MENSALIDADE_QUITADA = ["paga", "paga_externa", "assinatura_ativa"];
export function normalizarStatusMensalidade(valor: unknown, opcoes: { assinaturaAtiva?: unknown; modoPagamento?: unknown } = {}) {
  const texto = String(valor ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s-]+/g, "_").slice(0, 40);
  const mapa: Record<string, string> = { baixa_externa: "paga_externa", pago: "paga", paid: "paga", substituido: "substituida", replaced: "substituida", cancelado: "cancelada", canceled: "cancelada", cancelled: "cancelada", encerrado: "encerrada" };
  const status = mapa[texto] || texto;
  if (STATUS_MENSALIDADE_QUITADA.includes(status) || ["substituida", "cancelada", "encerrada"].includes(status)) return status;
  if (opcoes.assinaturaAtiva === true) return "assinatura_ativa";
  return status;
}
export function competenciaValida(valor: unknown) {
  const texto = String(valor ?? "").trim();
  const achado = texto.match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
  if (!achado || Number(achado[2]) < 1 || Number(achado[2]) > 12) return "";
  return `${achado[1]}-${achado[2]}`;
}
export function vencimentoValido(valor: unknown) {
  const texto = String(valor ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) || !competenciaValida(texto)) return "";
  const data = new Date(`${texto}T12:00:00`);
  const iso = (n: number) => String(n).padStart(2, "0");
  return Number.isNaN(data.getTime()) || `${data.getFullYear()}-${iso(data.getMonth() + 1)}-${iso(data.getDate())}` !== texto ? "" : texto;
}
export function modoPagamentoValido(valor: unknown) {
  const texto = String(valor ?? "").trim().toLowerCase();
  if (texto === "recorrente" || texto === "efi-recorrente") return "recorrente";
  if (texto === "manual" || texto === "efi") return "manual";
  return "";
}

function gravar(chave: string, valor: string) {
  db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(chave, valor);
}
function diasEntre(de: Date, ate: Date) {
  const a = Date.UTC(de.getFullYear(), de.getMonth(), de.getDate());
  const b = Date.UTC(ate.getFullYear(), ate.getMonth(), ate.getDate());
  return Math.round((b - a) / 86400000);
}
export function assinaturaAtual(agora = new Date(), ler: (chave: string, padrao?: string) => string = configValor) {
  const situacaoCrm = ler("assinatura_situacao", "");
  const vencimento = vencimentoValido(ler("assinatura_vencimento", ""));
  const competencia = competenciaValida(ler("assinatura_competencia", "")) || competenciaValida(vencimento);
  const mensalidadeStatus = normalizarStatusMensalidade(ler("assinatura_mensalidade_status", ""), { modoPagamento: ler("assinatura_modo_pagamento", "") });
  const mensalidadePagavel = !STATUS_MENSALIDADE_NAO_PAGAVEL.includes(mensalidadeStatus);
  const diasSuspensao = Math.max(0, Number(ler("assinatura_dias_suspensao", "15")) || 15);
  const base = {
    produto: "codariafood",
    plano: ler("assinatura_plano", ""),
    plano_nome: ler("assinatura_plano_nome", ""),
    valor_centavos: Number(ler("assinatura_valor_centavos", "0")) || 0,
    banco: ler("assinatura_banco", "compartilhado") === "dedicado" ? "dedicado" : "compartilhado",
    banco_valor_centavos: Number(ler("assinatura_banco_valor_centavos", "0")) || 0,
    vencimento,
    competencia,
    modo_pagamento: modoPagamentoValido(ler("assinatura_modo_pagamento", "")),
    mensalidade_status: mensalidadeStatus,
    mensalidade_pagavel: mensalidadePagavel,
    assinatura_ativa: mensalidadeStatus === "assinatura_ativa",
    dia_vencimento: Number(ler("assinatura_dia_vencimento", "0")) || 0,
    dias_suspensao: diasSuspensao,
    ultima_conferencia: ler("assinatura_ultima_conferencia", ""),
    link_pagamento: mensalidadePagavel ? ler("assinatura_link_pagamento", "") : "",
    contrato: ler("assinatura_contrato", ""),
    modulos: ler("assinatura_modulos", "").split(",").map((m) => m.trim()).filter(Boolean),
  };
  if (!situacaoCrm && !vencimento) return { ...base, estado: "nao_configurada" as EstadoAssinatura, dias_para_vencer: null, dias_atraso: 0, suspensa: false };
  const dataVencimento = vencimento ? new Date(`${vencimento.slice(0, 10)}T12:00:00`) : null;
  const diasParaVencer = dataVencimento && !Number.isNaN(dataVencimento.getTime()) ? diasEntre(agora, dataVencimento) : null;
  const diasAtrasoCrm = Math.max(0, Number(ler("assinatura_dias_atraso", "0")) || 0);
  const mensalidadeQuitada = STATUS_MENSALIDADE_QUITADA.includes(mensalidadeStatus);
  const diasAtraso = mensalidadeQuitada && situacaoCrm !== "suspensa" && situacaoCrm !== "cancelada" ? 0 : Math.max(diasParaVencer !== null && diasParaVencer < 0 ? -diasParaVencer : 0, diasAtrasoCrm);
  let estado: EstadoAssinatura = "em_dia";
  if (situacaoCrm === "cancelada") estado = "cancelada";
  else if (situacaoCrm === "suspensa" || diasAtraso > diasSuspensao) estado = "suspensa";
  else if (diasAtraso > 0 || situacaoCrm === "atrasada") estado = "atrasada";
  else if (diasParaVencer !== null && diasParaVencer <= 7) estado = "vencendo";
  return { ...base, estado, dias_para_vencer: diasParaVencer, dias_atraso: diasAtraso, suspensa: estado === "suspensa" || estado === "cancelada" };
}
export function registrarAssinatura(dados: any) {
  if (!dados || typeof dados !== "object") return;
  const texto = (v: unknown, max = 120) => String(v ?? "").trim().slice(0, max);
  const anterior = assinaturaAtual().estado;
  if (dados.plano !== undefined) gravar("assinatura_plano", texto(dados.plano, 60));
  if (dados.plano_nome !== undefined) gravar("assinatura_plano_nome", texto(dados.plano_nome, 80));
  if (dados.valor_centavos !== undefined) gravar("assinatura_valor_centavos", String(Math.max(0, Math.round(Number(dados.valor_centavos) || 0))));
  if (dados.banco !== undefined) gravar("assinatura_banco", dados.banco === "dedicado" ? "dedicado" : "compartilhado");
  if (dados.banco_valor_centavos !== undefined) gravar("assinatura_banco_valor_centavos", String(Math.max(0, Math.round(Number(dados.banco_valor_centavos) || 0))));
  if (dados.vencimento !== undefined) { gravar("assinatura_vencimento", vencimentoValido(dados.vencimento)); gravar("assinatura_vencimento_fonte", vencimentoValido(dados.vencimento) ? "crm" : ""); }
  const competencia = competenciaValida(dados.competencia) || competenciaValida(dados.vencimento);
  if (dados.competencia !== undefined || dados.vencimento !== undefined) gravar("assinatura_competencia", competencia);
  if (dados.modo_pagamento !== undefined) gravar("assinatura_modo_pagamento", modoPagamentoValido(dados.modo_pagamento));
  const statusBruto = dados.mensalidade_status ?? dados.status_cobranca ?? dados.cobranca_status ?? dados.status;
  const mensalidadeStatus = normalizarStatusMensalidade(statusBruto ?? "", { assinaturaAtiva: dados.assinatura_ativa, modoPagamento: dados.modo_pagamento ?? configValor("assinatura_modo_pagamento", "") });
  if (statusBruto !== undefined || dados.assinatura_ativa !== undefined) gravar("assinatura_mensalidade_status", mensalidadeStatus);
  if (STATUS_MENSALIDADE_NAO_PAGAVEL.includes(mensalidadeStatus)) gravar("assinatura_link_pagamento", "");
  if (dados.dias_suspensao !== undefined) gravar("assinatura_dias_suspensao", String(Math.max(0, Math.min(90, Math.round(Number(dados.dias_suspensao) || 15)))));
  if (dados.dias_atraso !== undefined) gravar("assinatura_dias_atraso", String(Math.max(0, Math.min(3650, Math.round(Number(dados.dias_atraso) || 0)))));
  if (dados.dia_vencimento !== undefined) gravar("assinatura_dia_vencimento", String(Math.max(0, Math.min(31, Math.round(Number(dados.dia_vencimento) || 0)))));
  if (dados.situacao !== undefined) gravar("assinatura_situacao", ["ativa", "aguardando_assinatura", "atrasada", "suspensa", "cancelada"].includes(texto(dados.situacao, 30)) ? texto(dados.situacao, 30) : "");
  if (dados.link_pagamento !== undefined) {
    const link = texto(dados.link_pagamento, 500);
    const statusGuardado = normalizarStatusMensalidade(configValor("assinatura_mensalidade_status", ""), { modoPagamento: configValor("assinatura_modo_pagamento", "") });
    gravar("assinatura_link_pagamento", !STATUS_MENSALIDADE_NAO_PAGAVEL.includes(statusGuardado) && (/^https:\/\/[^\s]+$/.test(link) || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/[^\s]*)?$/.test(link)) ? link : "");
  }
  if (dados.contrato !== undefined) gravar("assinatura_contrato", texto(dados.contrato, 80));
  if (dados.modulos !== undefined) gravar("assinatura_modulos", (Array.isArray(dados.modulos) ? dados.modulos : String(dados.modulos).split(",")).map((m: unknown) => texto(m, 40).toLowerCase()).filter((m: string) => /^[a-z0-9-]+$/.test(m)).join(","));
  gravar("assinatura_ultima_conferencia", new Date().toISOString());
  const atual = assinaturaAtual().estado;
  if (atual !== anterior) registrar("assinatura_estado", null, `Assinatura CodariaFood: ${anterior} para ${atual}`);
}
export function bloqueioAssinatura() {
  const assinatura = assinaturaAtual();
  if (!assinatura.suspensa) return null;
  return assinatura.estado === "cancelada"
    ? "Assinatura cancelada. As comandas abertas podem ser encerradas e os dados continuam guardados. Fale com a Codaria para reativar."
    : "Assinatura suspensa por atraso. As comandas abertas podem ser encerradas e os dados continuam guardados. Pague a mensalidade para liberar novas comandas.";
}
