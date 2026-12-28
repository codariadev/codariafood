import { createHash, createHmac, randomBytes } from "node:crypto";
import { configValor, db, registrar } from "@/lib/db";
import { STATUS_MENSALIDADE_NAO_PAGAVEL, STATUS_MENSALIDADE_QUITADA, assinaturaAtual, competenciaValida, modoPagamentoValido, normalizarStatusMensalidade, registrarAssinatura, vencimentoValido } from "@/lib/assinatura";
import { enderecoValido } from "@/lib/sincronia";
import { extrairListaCobrancas, linkPagamentoValido, normalizarCobrancaLista, type CobrancaLista } from "@/lib/cobrancas";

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
const linkValido = linkPagamentoValido;
export function cobrancaAtual() {
  const referencia = configValor("pagamentos_cobranca_referencia", "");
  if (!referencia) return null;
  const status = normalizarStatusMensalidade(configValor("pagamentos_cobranca_status", ""), { modoPagamento: configValor("pagamentos_cobranca_modo_pagamento", "") });
  const pagavel = !STATUS_MENSALIDADE_NAO_PAGAVEL.includes(status);
  return {
    referencia,
    tipo: configValor("pagamentos_cobranca_tipo", "mensalidade"),
    descricao: configValor("pagamentos_cobranca_descricao", ""),
    metodo: configValor("pagamentos_cobranca_metodo", "ambos"),
    status,
    pagavel,
    assinatura_ativa: status === "assinatura_ativa",
    competencia: competenciaValida(configValor("pagamentos_cobranca_competencia", "")) || competenciaDaReferencia(referencia),
    vencimento: vencimentoValido(configValor("pagamentos_cobranca_vencimento", "")),
    modo_pagamento: modoPagamentoValido(configValor("pagamentos_cobranca_modo_pagamento", "")),
    valor_centavos: Number(configValor("pagamentos_cobranca_valor_centavos", "0")) || 0,
    link_pagamento: pagavel ? configValor("pagamentos_cobranca_link", "") : "",
    repetida: configValor("pagamentos_cobranca_repetida", "") === "sim",
    atualizada_em: configValor("pagamentos_cobranca_atualizada_em", ""),
  };
}
function competenciaDaReferencia(referencia: string) {
  const achado = String(referencia || "").match(/^mensalidade-(\d{4}-\d{2})$/);
  return achado ? competenciaValida(achado[1]) : "";
}
function limparCobranca() {
  for (const chave of ["referencia", "tipo", "descricao", "metodo", "status", "competencia", "vencimento", "modo_pagamento", "valor_centavos", "link", "repetida", "atualizada_em"]) gravarConfig(`pagamentos_cobranca_${chave}`, "");
}
export function cobrancasListaAtual(): CobrancaLista[] {
  try {
    const lista = extrairListaCobrancas(JSON.parse(configValor("pagamentos_lista_json", "[]")));
    return lista || [];
  } catch { return []; }
}
function gravarListaCobrancas(lista: CobrancaLista[]) {
  gravarConfig("pagamentos_lista_json", JSON.stringify(lista.slice(0, 80)));
  gravarConfig("pagamentos_lista_atualizada_em", new Date().toISOString());
  gravarConfig("pagamentos_lista_erro", "");
}
function atualizarItemLista(item: CobrancaLista) {
  const lista = cobrancasListaAtual();
  const indice = lista.findIndex((cobranca) => cobranca.referencia === item.referencia);
  if (indice >= 0) lista[indice] = item;
  else if (!lista.length) lista.unshift(item);
  else return;
  gravarListaCobrancas(lista);
}
export function estadoPagamentos() {
  return {
    configurada: pagamentosConfigurado(),
    endereco: enderecoPagamentos(),
    tem_chave: Boolean(chavePagamentos()),
    ultima_conferencia: configValor("pagamentos_ultima_conferencia", ""),
    erro: configValor("pagamentos_erro", ""),
    cobranca: cobrancaAtual(),
    cobrancas: cobrancasListaAtual(),
    lista_atualizada_em: configValor("pagamentos_lista_atualizada_em", ""),
    lista_erro: configValor("pagamentos_lista_erro", ""),
  };
}
export async function listarCobrancasPagamentos() {
  if (!pagamentosConfigurado()) return { cobrancas: cobrancasListaAtual(), lista_atualizada_em: configValor("pagamentos_lista_atualizada_em", ""), lista_erro: "" };
  try {
    const dados = await chamarPagamentos("/pagamentos/v1/cobrancas?lista=1", "GET");
    const lista = extrairListaCobrancas(dados);
    if (!lista) throw new Error("A lista de cobranças da Codaria respondeu sem as cobranças.");
    gravarListaCobrancas(lista);
    return { cobrancas: lista, lista_atualizada_em: configValor("pagamentos_lista_atualizada_em", ""), lista_erro: "" };
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : "Não foi possível listar as cobranças com a Codaria agora.";
    gravarConfig("pagamentos_lista_erro", mensagem.slice(0, 300));
    return { cobrancas: cobrancasListaAtual(), lista_atualizada_em: configValor("pagamentos_lista_atualizada_em", ""), lista_erro: mensagem };
  }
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
  const item = normalizarCobrancaLista(cobranca);
  if (item) atualizarItemLista(item);
  const competenciaVigenteItem = assinaturaAtual().competencia;
  const principal = !item || (item.tipo === "mensalidade" && (!item.competencia || !competenciaVigenteItem || item.competencia === competenciaVigenteItem));
  if (!principal) return item;
  const referencia = String(cobranca.referencia).slice(0, 80);
  const status = normalizarStatusMensalidade(cobranca.mensalidade_status ?? cobranca.status ?? "", { assinaturaAtiva: cobranca.assinatura_ativa, modoPagamento: cobranca.modo_pagamento });
  const pagavel = !STATUS_MENSALIDADE_NAO_PAGAVEL.includes(status);
  const link = pagavel ? String(cobranca.link_pagamento || "").trim().slice(0, 500) : "";
  const competencia = competenciaValida(cobranca.competencia) || competenciaDaReferencia(referencia);
  const vencimento = vencimentoValido(cobranca.vencimento);
  gravarConfig("pagamentos_cobranca_referencia", referencia);
  gravarConfig("pagamentos_cobranca_tipo", String(cobranca.tipo || "mensalidade").slice(0, 30));
  gravarConfig("pagamentos_cobranca_descricao", item?.descricao || "");
  gravarConfig("pagamentos_cobranca_metodo", String(cobranca.metodo || "ambos").slice(0, 20));
  gravarConfig("pagamentos_cobranca_status", status);
  gravarConfig("pagamentos_cobranca_competencia", competencia);
  gravarConfig("pagamentos_cobranca_vencimento", vencimento && competenciaValida(vencimento) === competencia ? vencimento : "");
  gravarConfig("pagamentos_cobranca_modo_pagamento", modoPagamentoValido(cobranca.modo_pagamento));
  gravarConfig("pagamentos_cobranca_valor_centavos", String(Math.max(0, Math.round(Number(cobranca.valor_centavos) || 0))));
  gravarConfig("pagamentos_cobranca_link", linkValido(link) ? link : "");
  gravarConfig("pagamentos_cobranca_repetida", cobranca.repetida ? "sim" : "nao");
  gravarConfig("pagamentos_cobranca_atualizada_em", new Date().toISOString());
  const competenciaVigente = assinaturaAtual().competencia;
  if (!competencia || !competenciaVigente || competencia === competenciaVigente) registrarAssinatura({
    mensalidade_status: status,
    ...(competencia ? { competencia } : {}),
    ...(vencimento && competenciaValida(vencimento) === competencia ? { vencimento } : {}),
    ...(modoPagamentoValido(cobranca.modo_pagamento) ? { modo_pagamento: cobranca.modo_pagamento } : {}),
    link_pagamento: pagavel && linkValido(link) ? link : "",
  });
  return cobrancaAtual();
}
export async function conferirAssinaturaPagamentos() {
  try {
    const dados = await chamarPagamentos("/pagamentos/v1/assinatura", "GET");
    const assinatura = dados?.assinatura;
    if (!assinatura) throw new Error("A cobrança da Codaria respondeu sem os dados da assinatura.");
    const competencia = competenciaValida(assinatura.competencia) || competenciaValida(assinatura.vencimento);
    const vencimento = vencimentoValido(assinatura.vencimento);
    const statusBruto = assinatura.mensalidade_status ?? assinatura.status_cobranca ?? assinatura.cobranca_status ?? assinatura.status;
    const mensalidadeStatus = normalizarStatusMensalidade(statusBruto ?? "", { assinaturaAtiva: assinatura.assinatura_ativa, modoPagamento: assinatura.modo_pagamento });
    const vencimentoConhecido = configValor("assinatura_vencimento_fonte", "") === "crm" && (!competencia || competencia === assinaturaAtual().competencia);
    registrarAssinatura({
      plano: assinatura.plano,
      plano_nome: assinatura.plano_nome,
      valor_centavos: assinatura.valor_centavos,
      banco: assinatura.banco,
      banco_valor_centavos: assinatura.banco_valor_centavos,
      vencimento: assinatura.vencimento !== undefined ? (vencimento && competenciaValida(vencimento) === competencia ? vencimento : "") : vencimentoConhecido ? undefined : "",
      competencia: assinatura.competencia !== undefined || assinatura.vencimento !== undefined ? competencia : vencimentoConhecido ? undefined : "",
      modo_pagamento: assinatura.modo_pagamento,
      mensalidade_status: statusBruto !== undefined || assinatura.assinatura_ativa !== undefined ? mensalidadeStatus : undefined,
      dias_suspensao: assinatura.dias_suspensao,
      dias_atraso: assinatura.dias_atraso,
      dia_vencimento: assinatura.dia_vencimento,
      situacao: assinatura.situacao,
      link_pagamento: STATUS_MENSALIDADE_NAO_PAGAVEL.includes(mensalidadeStatus) ? "" : assinatura.link_pagamento,
      contrato: assinatura.contrato,
    });
    const competenciaVigente = assinaturaAtual().competencia;
    const cobranca = cobrancaAtual();
    if (competenciaVigente && cobranca && cobranca.tipo === "mensalidade" && cobranca.competencia && cobranca.competencia !== competenciaVigente) limparCobranca();
    return assinaturaAtual();
  } catch (e) {
    marcarErro(e instanceof Error ? e.message : "Não foi possível conferir a assinatura com a Codaria");
    throw e;
  }
}
export function referenciaMensalidade() {
  const assinatura = assinaturaAtual();
  const competencia = assinatura.competencia || competenciaValida(assinatura.vencimento);
  if (competencia) return `mensalidade-${competencia}`;
  const hoje = new Date();
  return `mensalidade-${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
}
let criacaoEmAndamento: Promise<any> | null = null;
export function criarCobrancaMensalidade(metodo: MetodoCobranca = "ambos", referenciaInformada?: string) {
  if (!criacaoEmAndamento) criacaoEmAndamento = criarCobrancaMensalidadeInterna(metodo, referenciaInformada).finally(() => { criacaoEmAndamento = null; });
  return criacaoEmAndamento;
}
async function criarCobrancaMensalidadeInterna(metodo: MetodoCobranca = "ambos", referenciaInformada?: string) {
  try {
    await conferirAssinaturaPagamentos().catch(() => null);
    const itemLista = referenciaInformada ? cobrancasListaAtual().find((cobranca) => cobranca.referencia === referenciaInformada) : undefined;
    if (itemLista && itemLista.tipo !== "mensalidade") {
      if (STATUS_MENSALIDADE_QUITADA.includes(itemLista.status)) return itemLista;
      if (!itemLista.pagavel) throw new Error("Esta cobrança não deve ser paga. Toque em conferir para ver a cobrança atual.");
      const corpoItem: Record<string, string | number> = { referencia: itemLista.referencia, tipo: itemLista.tipo, metodo };
      if (itemLista.valor_centavos > 0) corpoItem.valor = itemLista.valor_centavos / 100;
      if (itemLista.vencimento) corpoItem.vencimento = itemLista.vencimento;
      const dadosItem = await chamarPagamentos("/pagamentos/v1/cobrancas", "POST", corpoItem);
      const cobrancaItem = registrarCobranca(dadosItem?.cobranca);
      registrar("pagamentos_cobranca", null, `Cobrança ${itemLista.tipo} ${itemLista.referencia} pronta na Codaria (${cobrancaItem?.status || "sem status"}), sem multa nem juros`);
      await listarCobrancasPagamentos();
      return cobrancaItem;
    }
    const assinatura = assinaturaAtual();
    const referencia = referenciaInformada || referenciaMensalidade();
    const competencia = competenciaDaReferencia(referencia) || assinatura.competencia;
    const mesmaCompetencia = !assinatura.competencia || !competencia || assinatura.competencia === competencia;
    const statusConhecido = mesmaCompetencia ? assinatura.mensalidade_status : "";
    const cobrancaConhecida = cobrancaAtual();
    if (STATUS_MENSALIDADE_QUITADA.includes(statusConhecido) || (cobrancaConhecida?.referencia === referencia && STATUS_MENSALIDADE_QUITADA.includes(cobrancaConhecida.status))) {
      if (cobrancaConhecida?.referencia === referencia) return cobrancaConhecida;
      throw new Error(statusConhecido === "assinatura_ativa" ? "A assinatura no cartão já está ativa. Não precisa pagar de novo." : "Esta mensalidade já está paga. Não precisa pagar de novo.");
    }
    const modo = assinatura.modo_pagamento;
    const metodoFinal: MetodoCobranca = modo === "recorrente" ? "cartao" : metodo;
    const vencimento = mesmaCompetencia && assinatura.vencimento && competenciaValida(assinatura.vencimento) === competencia ? assinatura.vencimento : "";
    const corpo: Record<string, string> = { referencia, tipo: "mensalidade", metodo: metodoFinal };
    if (competencia) corpo.competencia = competencia;
    if (vencimento) corpo.vencimento = vencimento;
    if (modo) corpo.modo_pagamento = modo;
    const dados = await chamarPagamentos("/pagamentos/v1/cobrancas", "POST", corpo);
    const cobranca = registrarCobranca(dados?.cobranca);
    registrar("pagamentos_cobranca", null, `Cobrança da mensalidade ${referencia} ${cobranca?.repetida ? "já existia e foi reaproveitada" : "criada"} na Codaria (${cobranca?.status || "sem status"})`);
    await listarCobrancasPagamentos();
    return cobrancaAtual() || cobranca;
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
    const principal = cobrancaAtual()?.referencia === referencia;
    if (principal && cobranca && STATUS_MENSALIDADE_NAO_PAGAVEL.includes(cobranca.status)) await conferirAssinaturaPagamentos().catch(() => null);
    await listarCobrancasPagamentos();
    return principal ? cobrancaAtual() : cobranca;
  } catch (e) {
    marcarErro(e instanceof Error ? e.message : "Não foi possível conferir a cobrança com a Codaria");
    throw e;
  }
}
export async function conferirPagamentos() {
  let falha: unknown = null;
  try { await conferirAssinaturaPagamentos(); } catch (e) { falha = e; }
  let listaConferida = false;
  if (!falha) {
    const cobranca = cobrancaAtual();
    if (cobranca) {
      try { await consultarCobrancaPagamentos(cobranca.referencia); listaConferida = true; } catch (e) { falha = e; }
    }
  }
  if (!listaConferida) await listarCobrancasPagamentos();
  if (falha) throw falha;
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
