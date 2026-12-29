import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { buildAtual, chaveSincronia, enderecoSincronia, enderecoValido, instalacao, versaoAtual } from "@/lib/sincronia";

export type NivelLogRemoto = "erro" | "aviso" | "info";
export type OrigemLogRemoto = "caixa" | "garcom";
type OpcoesLogRemoto = { id?: string; criadoEm?: string; semDedupe?: boolean; janelaDedupeMs?: number };

const TETO_FILA = 1000;
const LOTE_ENVIO = 100;
const CHAVE_SENSIVEL = /(senha|password|passwd|pin|chave|token|authorization|autorizacao|segredo|secret|cpf|cnpj|cookie|sessao|session|credencial|credential|connection|database_url|dsn)/i;

let tabelaPronta = false;
let enviando = false;
let temporizadorDebounce: ReturnType<typeof setTimeout> | null = null;
let intervaloPeriodico: ReturnType<typeof setInterval> | null = null;
let proximaTentativaEm = 0;
const ultimosRegistros = new Map<string, number>();

function garantirTabela() {
  if (tabelaPronta) return;
  db.exec("CREATE TABLE IF NOT EXISTS logs_fila (id TEXT PRIMARY KEY, criado_em TEXT NOT NULL, nivel TEXT NOT NULL, origem TEXT NOT NULL, tipo TEXT NOT NULL, mensagem TEXT NOT NULL, contexto TEXT NOT NULL DEFAULT '{}', tentativas INTEGER NOT NULL DEFAULT 0)");
  tabelaPronta = true;
}

export function sanitizarTextoLog(valor: unknown, limite = 500) {
  let texto = String(valor ?? "");
  texto = texto.replace(/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s"'<>]+/gi, "[removido]");
  texto = texto.replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s:]+(?::[^/@\s]*)?@/gi, "$1[removido]@");
  texto = texto.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [removido]");
  texto = texto.replace(/\b(authorization|autoriza[cç][aã]o)\s*[:=]\s*[^\s,;]+/gi, "$1: [removido]");
  texto = texto.replace(/\b(senha|password|passwd|pin|chave|token|segredo|secret|credencial|credential|cookie|sess[aã]o|session|api[_-]?key|access[_-]?key|connection[_-]?string|database[_-]?url)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;}&]+)/gi, "$1$2[removido]");
  texto = texto.replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[cpf removido]");
  texto = texto.replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "[cnpj removido]");
  texto = texto.replace(/(^|[^\d])(\d{11})(?=$|[^\d])/g, "$1[documento removido]");
  texto = texto.replace(/\b[A-Za-z0-9+/=_-]{40,}\b/g, "[removido]");
  return texto.slice(0, limite);
}

function sanitizarValorLog(valor: unknown, profundidade: number): unknown {
  if (valor === null || valor === undefined) return valor ?? null;
  if (typeof valor === "string") return sanitizarTextoLog(valor, 500);
  if (typeof valor === "number" || typeof valor === "boolean") return valor;
  if (profundidade >= 4) return "[resumido]";
  if (Array.isArray(valor)) return valor.slice(0, 20).map((item) => sanitizarValorLog(item, profundidade + 1));
  if (typeof valor === "object") {
    const limpo: Record<string, unknown> = {};
    for (const [chave, item] of Object.entries(valor as Record<string, unknown>).slice(0, 30)) {
      if (CHAVE_SENSIVEL.test(chave)) continue;
      limpo[chave.slice(0, 60)] = sanitizarValorLog(item, profundidade + 1);
    }
    return limpo;
  }
  return sanitizarTextoLog(String(valor), 200);
}

export function sanitizarContextoLog(contexto: unknown): Record<string, unknown> {
  try {
    const limpo = sanitizarValorLog(contexto && typeof contexto === "object" && !Array.isArray(contexto) ? contexto : {}, 0) as Record<string, unknown>;
    const serializado = JSON.stringify(limpo);
    if (serializado.length <= 2000) return limpo;
    return { truncado: true, resumo: serializado.slice(0, 1900) };
  } catch {
    return {};
  }
}

function aplicarTetoFila() {
  const total = (db.prepare("SELECT COUNT(*) AS n FROM logs_fila").get() as { n: number }).n;
  let excesso = total - TETO_FILA;
  if (excesso <= 0) return;
  for (const nivel of ["info", "aviso", "erro"]) {
    if (excesso <= 0) break;
    const removidos = db.prepare("DELETE FROM logs_fila WHERE id IN (SELECT id FROM logs_fila WHERE nivel=? ORDER BY criado_em ASC LIMIT ?)").run(nivel, excesso);
    excesso -= Number(removidos.changes || 0);
  }
}

function agendarEnvio(esperaMs: number) {
  try {
    if (temporizadorDebounce) clearTimeout(temporizadorDebounce);
    temporizadorDebounce = setTimeout(() => { enviarLogsRemotos().catch(() => { }); }, Math.max(0, esperaMs));
    if (typeof temporizadorDebounce.unref === "function") temporizadorDebounce.unref();
  } catch { }
}

export function iniciarLogsRemotos() {
  try {
    garantirTabela();
    if (!intervaloPeriodico) {
      intervaloPeriodico = setInterval(() => { enviarLogsRemotos().catch(() => { }); }, 60000);
      if (typeof intervaloPeriodico.unref === "function") intervaloPeriodico.unref();
    }
    agendarEnvio(3000);
  } catch { }
}

export function registrarLogRemoto(nivel: NivelLogRemoto, origem: OrigemLogRemoto, tipo: string, mensagem: string, contexto: Record<string, unknown> = {}, opcoes: OpcoesLogRemoto = {}) {
  try {
    garantirTabela();
    iniciarLogsRemotos();
    const nivelLimpo: NivelLogRemoto = nivel === "erro" || nivel === "aviso" ? nivel : "info";
    const origemLimpa: OrigemLogRemoto = origem === "garcom" ? "garcom" : "caixa";
    const tipoLimpo = sanitizarTextoLog(tipo || "log", 60).replace(/[^a-zA-Z0-9_.-]/g, "_") || "log";
    const mensagemLimpa = sanitizarTextoLog(mensagem || tipoLimpo, 500);
    if (!opcoes.semDedupe) {
      const chaveDedupe = `${origemLimpa}:${tipoLimpo}:${mensagemLimpa}`;
      const agoraMs = Date.now();
      const janela = opcoes.janelaDedupeMs ?? 60000;
      const ultimo = ultimosRegistros.get(chaveDedupe) || 0;
      if (agoraMs - ultimo < janela) return "";
      ultimosRegistros.set(chaveDedupe, agoraMs);
      if (ultimosRegistros.size > 500) {
        for (const [chave, quando] of ultimosRegistros) if (agoraMs - quando > 10 * 60000) ultimosRegistros.delete(chave);
      }
    }
    const id = opcoes.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opcoes.id) ? opcoes.id : randomUUID();
    const criadoEm = opcoes.criadoEm && !Number.isNaN(Date.parse(opcoes.criadoEm)) ? new Date(opcoes.criadoEm).toISOString() : new Date().toISOString();
    const contextoLimpo = sanitizarContextoLog(contexto);
    const resultado = db.prepare("INSERT OR IGNORE INTO logs_fila(id,criado_em,nivel,origem,tipo,mensagem,contexto) VALUES(?,?,?,?,?,?,?)")
      .run(id, criadoEm, nivelLimpo, origemLimpa, tipoLimpo, mensagemLimpa, JSON.stringify(contextoLimpo));
    if (!Number(resultado.changes || 0)) return id;
    aplicarTetoFila();
    const esperaBackoff = Math.max(0, proximaTentativaEm - Date.now());
    agendarEnvio(Math.max(2000, esperaBackoff));
    return id;
  } catch {
    return "";
  }
}

export async function enviarLogsRemotos() {
  if (enviando) return { enviados: 0, pendentes: 0 };
  try {
    garantirTabela();
    const pendentesAntes = (db.prepare("SELECT COUNT(*) AS n FROM logs_fila").get() as { n: number }).n;
    if (!pendentesAntes) return { enviados: 0, pendentes: 0 };
    if (Date.now() < proximaTentativaEm) return { enviados: 0, pendentes: pendentesAntes };
    const endereco = enderecoSincronia();
    const chave = chaveSincronia();
    if (!chave || !endereco || !enderecoValido(endereco)) return { enviados: 0, pendentes: pendentesAntes };
    enviando = true;
    const lote = db.prepare("SELECT id,criado_em,nivel,origem,tipo,mensagem,contexto,tentativas FROM logs_fila ORDER BY criado_em ASC LIMIT ?").all(LOTE_ENVIO) as any[];
    try {
      const resposta = await fetch(`${endereco}/sincronia/logs`, {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${chave}` },
        body: JSON.stringify({
          instalacao: instalacao(),
          versao: versaoAtual,
          build: buildAtual,
          eventos: lote.map((item) => ({
            id: item.id,
            criado_em: item.criado_em,
            nivel: item.nivel,
            origem: item.origem,
            tipo: item.tipo,
            mensagem: sanitizarTextoLog(item.mensagem, 500),
            contexto: sanitizarContextoLog((() => { try { return JSON.parse(item.contexto); } catch { return {}; } })()),
          })),
        }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(`CRM respondeu ${resposta.status} ao receber logs`);
      const aceitos: string[] = Array.isArray(dados.aceitos) ? dados.aceitos.map(String) : [];
      let enviados = 0;
      for (const id of aceitos) {
        const removido = db.prepare("DELETE FROM logs_fila WHERE id=?").run(id);
        enviados += Number(removido.changes || 0);
      }
      if (enviados > 0) {
        proximaTentativaEm = 0;
        const restantes = (db.prepare("SELECT COUNT(*) AS n FROM logs_fila").get() as { n: number }).n;
        if (restantes > 0) agendarEnvio(2000);
        return { enviados, pendentes: restantes };
      }
      throw new Error("CRM nao confirmou nenhum log do lote");
    } catch (erro) {
      const maiorTentativa = Math.max(0, ...lote.map((item) => Number(item.tentativas || 0)));
      const espera = Math.min(5 * 60000, 5000 * 2 ** Math.min(maiorTentativa, 6));
      proximaTentativaEm = Date.now() + espera;
      try { db.prepare(`UPDATE logs_fila SET tentativas=tentativas+1 WHERE id IN (${lote.map(() => "?").join(",")})`).run(...lote.map((item) => item.id)); } catch { }
      agendarEnvio(espera);
      const pendentes = (db.prepare("SELECT COUNT(*) AS n FROM logs_fila").get() as { n: number }).n;
      return { enviados: 0, pendentes, erro: erro instanceof Error ? erro.message : "falha ao enviar logs" };
    }
  } catch {
    return { enviados: 0, pendentes: 0 };
  } finally {
    enviando = false;
  }
}
