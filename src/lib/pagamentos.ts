import { createHash, createHmac, randomBytes } from "node:crypto";
import { configValor, db, registrar } from "@/lib/db";
import { assinaturaAtual, registrarAssinatura } from "@/lib/assinatura";
import { enderecoValido } from "@/lib/sincronia";

export type MetodoCobranca = "cartao" | "boleto" | "ambos";

function gravarConfig(chave: string, valor: string) {
  db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(chave, valor);
}
export function enderecoPagamentos() {
  return (process.env.CODARIA_PAGAMENTOS_URL || configValor("pagamentos_endereco", "")).trim().replace(/\/+$/, "");
}
function chavePagamentos() {
  return (process.env.CODARIA_PAGAMENTOS_CHAVE || configValor("pagamentos_chave", "")).trim();
}
export function pagamentosConfigurado() {
  return Boolean(enderecoPagamentos() && chavePagamentos());
}
function linkValido(link: string) {
  if (/^https:\/\/[^\s]+$/.test(link)) return true;
  try {
    const url = new URL(link);
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch { return false; }
}
export function cobrancaAtual() {
  const referencia = configValor("pagamentos_cobranca_referencia", "");
  if (!referencia) return null;
  return {
    referencia,
    tipo: configValor("pagamentos_cobranca_tipo", "mensalidade"),
    metodo: configValor("pagamentos_cobranca_metodo", "ambos"),
    status: configValor("pagamentos_cobranca_status", ""),
    valor_centavos: Number(configValor("pagamentos_cobranca_valor_centavos", "0")) || 0,
    link_pagamento: configValor("pagamentos_cobranca_link", ""),
    repetida: configValor("pagamentos_cobranca_repetida", "") === "sim",
    atualizada_em: configValor("pagamentos_cobranca_atualizada_em", ""),
  };
}
export function estadoPagamentos() {
  return {
    configurada: pagamentosConfigurado(),
    endereco: enderecoPagamentos(),
    tem_chave: Boolean(chavePagamentos()),
    ultima_conferencia: configValor("pagamentos_ultima_conferencia", ""),
    erro: configValor("pagamentos_erro", ""),
    cobranca: cobrancaAtual(),
  };
}
function marcarErro(mensagem: string) {
  gravarConfig("pagamentos_erro", mensagem.slice(0, 300));
}
async function chamarPagamentos(caminho: string, metodo: string, corpo?: unknown) {
  const endereco = enderecoPagamentos();
  const chave = chavePagamentos();
  if (!endereco || !chave) throw new Error("A cobrança da Codaria ainda não foi configurada neste sistema. Fale com a Codaria para colocar o endereço e a chave.");
  if (!enderecoValido(endereco)) throw new Error("O endereço da cobrança da Codaria precisa começar com https://");
  const corpoTexto = corpo === undefined ? "" : JSON.stringify(corpo);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const nonce = randomBytes(18).toString("base64url");
  const caminhoAssinado = caminho.split("?")[0];
  const hashCorpo = createHash("sha256").update(corpoTexto).digest("hex");
  const manifesto = [metodo.toUpperCase(), caminhoAssinado, timestamp, nonce, hashCorpo].join("\n");
  const assinatura = createHmac("sha256", createHash("sha256").update(chave).digest("hex")).update(manifesto).digest("hex");
  let resposta: Response;
  try {
    resposta = await fetch(`${endereco}${caminho}`, {
      method: metodo,
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${chave}`,
        "Content-Type": "application/json",
        "x-codaria-timestamp": timestamp,
        "x-codaria-nonce": nonce,
        "x-codaria-assinatura": assinatura,
      },
      body: corpo === undefined ? undefined : corpoTexto,
    });
  } catch {
    throw new Error("Sem internet ou a cobrança da Codaria está fora do ar. Nada foi cobrado; tente de novo quando a internet voltar.");
  }
  const dados = await resposta.json().catch(() => ({} as any));
  if (!resposta.ok) throw new Error(String(dados?.erro || `A cobrança da Codaria respondeu ${resposta.status}. Tente de novo; repetir com a mesma referência não duplica.`));
  gravarConfig("pagamentos_ultima_conferencia", new Date().toISOString());
  marcarErro("");
  return dados;
}
function registrarCobranca(cobranca: any) {
  if (!cobranca || typeof cobranca !== "object" || !cobranca.referencia) throw new Error("A cobrança da Codaria respondeu sem os dados da cobrança. Tente conferir de novo.");
  const link = String(cobranca.link_pagamento || "").trim().slice(0, 500);
  gravarConfig("pagamentos_cobranca_referencia", String(cobranca.referencia).slice(0, 80));
  gravarConfig("pagamentos_cobranca_tipo", String(cobranca.tipo || "mensalidade").slice(0, 30));
  gravarConfig("pagamentos_cobranca_metodo", String(cobranca.metodo || "ambos").slice(0, 20));
  gravarConfig("pagamentos_cobranca_status", String(cobranca.status || "").slice(0, 40));
  gravarConfig("pagamentos_cobranca_valor_centavos", String(Math.max(0, Math.round(Number(cobranca.valor_centavos) || 0))));
  gravarConfig("pagamentos_cobranca_link", linkValido(link) ? link : "");
  gravarConfig("pagamentos_cobranca_repetida", cobranca.repetida ? "sim" : "nao");
  gravarConfig("pagamentos_cobranca_atualizada_em", new Date().toISOString());
  if (linkValido(link) && cobranca.status !== "paga") registrarAssinatura({ link_pagamento: link });
  if (cobranca.status === "paga") registrarAssinatura({ link_pagamento: "" });
  return cobrancaAtual();
}
function vencimentoDaApi(dados: any) {
  const dia = Math.min(28, Math.max(1, Math.round(Number(dados.dia_vencimento) || 0)));
  if (!dia) return "";
  const hoje = new Date();
  const diasAtraso = Math.max(0, Math.round(Number(dados.dias_atraso) || 0));
  const data = diasAtraso > 0
    ? new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - diasAtraso)
    : new Date(hoje.getFullYear(), hoje.getMonth() + (hoje.getDate() > dia ? 1 : 0), dia);
  const iso = (n: number) => String(n).padStart(2, "0");
  return `${data.getFullYear()}-${iso(data.getMonth() + 1)}-${iso(data.getDate())}`;
}
export async function conferirAssinaturaPagamentos() {
  try {
    const dados = await chamarPagamentos("/pagamentos/v1/assinatura", "GET");
    const assinatura = dados?.assinatura;
    if (!assinatura) throw new Error("A cobrança da Codaria respondeu sem os dados da assinatura.");
    registrarAssinatura({
      plano: assinatura.plano,
      valor_centavos: assinatura.valor_centavos,
      banco: assinatura.banco,
      vencimento: vencimentoDaApi(assinatura),
      dias_suspensao: assinatura.dias_suspensao,
      dias_atraso: assinatura.dias_atraso,
      dia_vencimento: assinatura.dia_vencimento,
      situacao: assinatura.situacao,
      link_pagamento: assinatura.link_pagamento || "",
      contrato: assinatura.contrato,
    });
    return assinaturaAtual();
  } catch (e) {
    marcarErro(e instanceof Error ? e.message : "Não foi possível conferir a assinatura com a Codaria");
    throw e;
  }
}
export function referenciaMensalidade() {
  const vencimento = assinaturaAtual().vencimento;
  if (/^\d{4}-\d{2}/.test(vencimento)) return `mensalidade-${vencimento.slice(0, 7)}`;
  const hoje = new Date();
  return `mensalidade-${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
}
export async function criarCobrancaMensalidade(metodo: MetodoCobranca = "ambos", referencia = referenciaMensalidade()) {
  try {
    const dados = await chamarPagamentos("/pagamentos/v1/cobrancas", "POST", { referencia, tipo: "mensalidade", metodo });
    const cobranca = registrarCobranca(dados?.cobranca);
    registrar("pagamentos_cobranca", null, `Cobrança da mensalidade ${referencia} ${cobranca?.repetida ? "já existia e foi reaproveitada" : "criada"} na Codaria (${cobranca?.status || "sem status"})`);
    return cobranca;
  } catch (e) {
    marcarErro(e instanceof Error ? e.message : "Não foi possível criar a cobrança da mensalidade");
    throw e;
  }
}
export async function consultarCobrancaPagamentos(referencia = cobrancaAtual()?.referencia || "") {
  if (!referencia) return null;
  try {
    const dados = await chamarPagamentos(`/pagamentos/v1/cobrancas?referencia=${encodeURIComponent(referencia)}`, "GET");
    const cobranca = registrarCobranca(dados?.cobranca);
    if (cobranca?.status === "paga") await conferirAssinaturaPagamentos();
    return cobranca;
  } catch (e) {
    marcarErro(e instanceof Error ? e.message : "Não foi possível conferir a cobrança com a Codaria");
    throw e;
  }
}
export async function conferirPagamentos() {
  const cobranca = await consultarCobrancaPagamentos();
  if (cobranca?.status !== "paga") await conferirAssinaturaPagamentos();
  return estadoPagamentos();
}
let agendado = false;
export function agendarPagamentos() {
  if (agendado) return;
  agendado = true;
  const rodar = () => { if (pagamentosConfigurado()) conferirPagamentos().catch(() => { }); };
  const inicial = setTimeout(rodar, 30000);
  if (typeof inicial.unref === "function") inicial.unref();
  const intervalo = setInterval(rodar, 60 * 60000);
  if (typeof intervalo.unref === "function") intervalo.unref();
}
