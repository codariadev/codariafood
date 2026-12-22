import { configValor, db, registrar } from "@/lib/db";

export type EstadoAssinatura = "nao_configurada" | "em_dia" | "vencendo" | "atrasada" | "suspensa" | "cancelada";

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
  const vencimento = ler("assinatura_vencimento", "");
  const diasSuspensao = Math.max(0, Number(ler("assinatura_dias_suspensao", "15")) || 15);
  const base = {
    produto: "codariafood",
    plano: ler("assinatura_plano", ""),
    plano_nome: ler("assinatura_plano_nome", ""),
    valor_centavos: Number(ler("assinatura_valor_centavos", "0")) || 0,
    banco: ler("assinatura_banco", "compartilhado") === "dedicado" ? "dedicado" : "compartilhado",
    banco_valor_centavos: Number(ler("assinatura_banco_valor_centavos", "0")) || 0,
    vencimento,
    dia_vencimento: Number(ler("assinatura_dia_vencimento", "0")) || 0,
    dias_suspensao: diasSuspensao,
    ultima_conferencia: ler("assinatura_ultima_conferencia", ""),
    link_pagamento: ler("assinatura_link_pagamento", ""),
    contrato: ler("assinatura_contrato", ""),
  };
  if (!situacaoCrm && !vencimento) return { ...base, estado: "nao_configurada" as EstadoAssinatura, dias_para_vencer: null, dias_atraso: 0, suspensa: false };
  const dataVencimento = vencimento ? new Date(`${vencimento.slice(0, 10)}T12:00:00`) : null;
  const diasParaVencer = dataVencimento && !Number.isNaN(dataVencimento.getTime()) ? diasEntre(agora, dataVencimento) : null;
  const diasAtrasoCrm = Math.max(0, Number(ler("assinatura_dias_atraso", "0")) || 0);
  const diasAtraso = diasParaVencer !== null && diasParaVencer < 0 ? -diasParaVencer : situacaoCrm === "atrasada" || situacaoCrm === "suspensa" ? diasAtrasoCrm : 0;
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
  if (dados.vencimento !== undefined) gravar("assinatura_vencimento", texto(dados.vencimento, 30));
  if (dados.dias_suspensao !== undefined) gravar("assinatura_dias_suspensao", String(Math.max(0, Math.min(90, Math.round(Number(dados.dias_suspensao) || 15)))));
  if (dados.dias_atraso !== undefined) gravar("assinatura_dias_atraso", String(Math.max(0, Math.min(3650, Math.round(Number(dados.dias_atraso) || 0)))));
  if (dados.dia_vencimento !== undefined) gravar("assinatura_dia_vencimento", String(Math.max(0, Math.min(31, Math.round(Number(dados.dia_vencimento) || 0)))));
  if (dados.situacao !== undefined) gravar("assinatura_situacao", ["ativa", "atrasada", "suspensa", "cancelada"].includes(texto(dados.situacao, 20)) ? texto(dados.situacao, 20) : "ativa");
  if (dados.link_pagamento !== undefined) {
    const link = texto(dados.link_pagamento, 500);
    gravar("assinatura_link_pagamento", /^https:\/\/[^\s]+$/.test(link) || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/[^\s]*)?$/.test(link) ? link : "");
  }
  if (dados.contrato !== undefined) gravar("assinatura_contrato", texto(dados.contrato, 80));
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
