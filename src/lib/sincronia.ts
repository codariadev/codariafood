import { createHash, randomUUID } from "node:crypto";
import { readFileSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import pacote from "../../package.json";
import { db, configValor, registrar, fazerBackup } from "@/lib/db";
import { registrarAssinatura } from "@/lib/assinatura";

export const versaoAtual = pacote.version;

function pastaDados() {
  return process.env.CODARIAFOOD_DATA_DIR || (process.env.VERCEL ? "/tmp/codariafood-data" : path.join(process.cwd(), "data"));
}

function gravarConfig(chave: string, valor: string) {
  db.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(chave, valor);
}
export const ENDERECO_PADRAO_CRM = "https://codariacrm.vercel.app";
export const buildAtual = process.env.CODARIAFOOD_BUILD_ID || "desenvolvimento";

function enderecoGravadoUtilizavel(endereco: string) {
  try {
    const url = new URL(endereco);
    if (url.port === "3100") return false;
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function enderecoSincronia() {
  const gravado = configValor("sincronia_endereco", "").trim().replace(/\/+$/, "");
  // Vinculo automatico valido vence env/banco antigos. Endereco local gravado
  // por teste/versao antiga fazia o Food chamar ele mesmo na porta 3100 em
  // vez do CRM; nesse caso producao sempre volta ao CRM padrao.
  if (configValor("sincronia_vinculo_automatico", "") === "sim" && gravado && enderecoGravadoUtilizavel(gravado)) return gravado;
  const ambiente = String(process.env.CODARIAFOOD_SINCRONIA_URL || "").trim().replace(/\/+$/, "");
  if (ambiente) return ambiente;
  if (gravado && enderecoGravadoUtilizavel(gravado)) return gravado;
  return ENDERECO_PADRAO_CRM;
}
export function marcarAguardandoRestauracaoSeCaixaNovo() {
  // Troca de PC: caixa novo, sem movimento e que nunca enviou copia, nao pode
  // subir o snapshot vazio por cima da ultima copia guardada antes de o dono
  // decidir restaurar ou comecar do zero.
  if (configValor("sincronia_ultimo_snapshot", "")) return;
  if (configValor("sincronia_restauracao_decisao", "") === "decidido") return;
  const movimento = (db.prepare("SELECT (SELECT COUNT(*) FROM pedidos) + (SELECT COUNT(*) FROM pagamentos) AS n").get() as { n: number }).n;
  if (movimento > 0) return;
  gravarConfig("sincronia_restauracao_decisao", "aguardando");
}
export function gravarVinculoAutomatico(chave: string, enderecoUsado = "") {
  const chaveAnterior = configValor("sincronia_chave", "");
  const endereco = (enderecoUsado || enderecoSincronia()).trim().replace(/\/+$/, "");
  gravarConfig("sincronia_endereco", endereco);
  gravarConfig("sincronia_chave", chave);
  gravarConfig("sincronia_vinculo_automatico", "sim");
  gravarConfig("sincronia_ativa", "sim");
  gravarConfig("sincronia_auto_ligada", "sim");
  gravarConfig("pagamentos_endereco", endereco);
  gravarConfig("pagamentos_chave", chave);
  if (chave !== chaveAnterior) marcarAguardandoRestauracaoSeCaixaNovo();
  registrar("vinculo_automatico_crm", null, "Caixa vinculado ao CRM automaticamente no primeiro acesso do dono; chave do caixa guardada sem aparecer na tela e usada na sincronia e na cobrança");
  import("@/lib/logs-remotos").then(({ registrarLogRemoto, enviarLogsRemotos }) => {
    registrarLogRemoto("info", "caixa", "caixa_vinculado", "Caixa vinculado ao CRM e logs em tempo real liberados", { versao: versaoAtual, build: buildAtual }, { semDedupe: true });
    return enviarLogsRemotos();
  }).catch(() => { });
}
export function chaveSincronia() {
  const gravada = configValor("sincronia_chave", "").trim();
  const enderecoGravado = configValor("sincronia_endereco", "").trim().replace(/\/+$/, "");
  // Vinculo automatico valido vence chave antiga do ambiente/banco. Se o
  // endereco gravado era local/invalido, a chave gravada junto dele nao
  // pertence ao CRM de producao e nao deve ser enviada para la.
  if (configValor("sincronia_vinculo_automatico", "") === "sim" && gravada && enderecoGravadoUtilizavel(enderecoGravado)) return gravada;
  const ambiente = String(process.env.CODARIAFOOD_SINCRONIA_CHAVE || "").trim();
  if (ambiente) return ambiente;
  if (enderecoGravado && !enderecoGravadoUtilizavel(enderecoGravado)) return "";
  return gravada;
}
export function enderecoValido(endereco: string) {
  try {
    const url = new URL(endereco);
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch { return false; }
}
export function instalacao() {
  let id = configValor("sincronia_instalacao", "");
  if (!id) { id = randomUUID(); gravarConfig("sincronia_instalacao", id); }
  return id;
}
function marcarEstado(estado: string, erro = "") {
  gravarConfig("sincronia_estado", estado);
  gravarConfig("sincronia_erro", erro.slice(0, 300));
}
function enfileirar(chave: string, tipo: string, conteudo: unknown) {
  if (db.prepare("SELECT id FROM sincronia_registro WHERE chave=?").get(chave)) return;
  db.prepare("INSERT OR IGNORE INTO sincronia_fila(chave,tipo,conteudo,criado_em) VALUES(?,?,?,?)").run(chave, tipo, JSON.stringify(conteudo), new Date().toISOString());
}
function enfileirarEventos() {
  const ultimo = Number(configValor("sincronia_ultimo_evento", "0")) || 0;
  const eventos = db.prepare("SELECT id,tipo,usuario_id,detalhe,criado_em FROM eventos WHERE id>? ORDER BY id LIMIT 500").all(ultimo) as any[];
  if (!eventos.length) return;
  const de = eventos[0].id;
  const ate = eventos[eventos.length - 1].id;
  enfileirar(`eventos:${instalacao()}:${de}-${ate}`, "eventos", { de, ate, eventos });
}
function enfileirarSnapshot(forcar = false) {
  const ultimoMovimento = (db.prepare("SELECT COALESCE(MAX(id),0) AS id FROM eventos WHERE tipo NOT LIKE 'sincronia%' AND tipo<>'restauracao_nuvem_preparada'").get() as { id: number }).id;
  if (!forcar && ultimoMovimento <= (Number(configValor("sincronia_snapshot_evento", "0")) || 0)) return;
  if (db.prepare("SELECT id FROM sincronia_fila WHERE tipo='snapshot'").get()) return;
  const pasta = pastaDados();
  const temporario = path.join(pasta, `sincronia-${process.pid}-${Date.now()}.db`);
  try {
    db.exec(`VACUUM INTO '${temporario.replace(/'/g, "''")}'`);
    const bytes = readFileSync(temporario);
    const hash = createHash("sha256").update(bytes).digest("hex");
    if (!forcar && hash === configValor("sincronia_ultimo_snapshot", "")) return;
    enfileirar(forcar ? `snapshot:${instalacao()}:${hash}:manual-${Date.now()}` : `snapshot:${instalacao()}:${hash}`, "snapshot", { nome: "codariafood.db", hash, ate_evento: ultimoMovimento, conteudo_base64: bytes.toString("base64") });
  } finally {
    try { unlinkSync(temporario); } catch { }
  }
}
async function chamar(caminho: string, opcoes: RequestInit = {}) {
  const resposta = await fetch(`${enderecoSincronia()}${caminho}`, {
    ...opcoes,
    signal: AbortSignal.timeout(10000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${chaveSincronia()}`, ...(opcoes.headers || {}) },
  });
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw Object.assign(new Error(dados.erro || `O serviço de sincronia respondeu ${resposta.status}`), { status: resposta.status });
  return dados;
}
function versaoMaisNova(nova: string, atual: string) {
  const partes = (v: string) => v.split(".").map((n) => Number(n) || 0);
  const a = partes(nova);
  const b = partes(atual);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}
async function conferirVersao() {
  try {
    const dados = await chamar("/sincronia/versao");
    const nova = String(dados.versao || "");
    gravarConfig("sincronia_versao_nova", nova && versaoMaisNova(nova, versaoAtual) ? nova : "");
  } catch { }
}
async function conferirAssinatura() {
  try {
    const dados = await chamar(`/assinatura?instalacao=${encodeURIComponent(instalacao())}&produto=codariafood`);
    if (dados.assinatura) registrarAssinatura(dados.assinatura);
  } catch { }
}
let sincronizando = false;
export async function sincronizarAgora(forcar = false) {
  if (configValor("sincronia_ativa", "nao") !== "sim") {
    if (configValor("sincronia_vinculo_automatico", "") === "sim" && configValor("sincronia_auto_ligada", "") !== "sim") {
      gravarConfig("sincronia_ativa", "sim");
      gravarConfig("sincronia_auto_ligada", "sim");
      registrar("sincronia_ligada_automatica", null, "Sincronia ligada sozinha: caixa vinculado ao CRM não pode ficar sem enviar cópia para o banco");
    } else {
      if (chaveSincronia()) { try { const { registrarLogRemoto } = await import("@/lib/logs-remotos"); registrarLogRemoto("aviso", "caixa", "sincronia_desligada", "Caixa vinculado, mas a sincronia está desligada nas configurações; nada sobe para o banco", {}, { janelaDedupeMs: 30 * 60000 }); } catch { } }
      return { estado: "desligada", pendentes: 0 };
    }
  }
  if (!enderecoSincronia() || !chaveSincronia()) { marcarEstado("erro", "Falta o endereço ou a chave de acesso da sincronia"); try { const { registrarLogRemoto } = await import("@/lib/logs-remotos"); registrarLogRemoto("aviso", "caixa", "sincronia_sem_vinculo", "Sincronia ligada sem endereço ou chave do caixa", {}, { janelaDedupeMs: 30 * 60000 }); } catch { } return { estado: "erro", pendentes: 0 }; }
  if (!enderecoValido(enderecoSincronia())) { marcarEstado("erro", "O endereço da sincronia precisa ser https"); return { estado: "erro", pendentes: 0 }; }
  if (sincronizando) return { estado: configValor("sincronia_estado", "aguardando_internet"), pendentes: (db.prepare("SELECT COUNT(*) AS n FROM sincronia_fila").get() as { n: number }).n };
  sincronizando = true;
  try {
    if (configValor("sincronia_restauracao_decisao", "") !== "decidido" && !configValor("sincronia_ultimo_snapshot", "")) {
      marcarAguardandoRestauracaoSeCaixaNovo();
      if (configValor("sincronia_restauracao_decisao", "") === "aguardando") {
        const dadosCopias = await chamar(`/sincronia/copias?instalacao=${encodeURIComponent(instalacao())}&limite=50`).catch(async () => {
          // CRM sem a rota de copias (404 da rota): cai para a ultima copia.
          // Sem copia nenhuma, o ultimo responde 404: nao e erro, caixa novo
          // decide sozinho e o primeiro uso aparece.
          const dadosUltimo = await chamar(`/sincronia/ultimo?instalacao=${encodeURIComponent(instalacao())}`).catch((falhaUltimo: any) => {
            if (falhaUltimo?.status === 404) return { snapshot: null };
            throw falhaUltimo;
          });
          return { copias: dadosUltimo.snapshot ? [{ chave: dadosUltimo.snapshot.chave, criado_em: dadosUltimo.snapshot.criado_em, instalacao: String(dadosUltimo.snapshot.chave || "").split(":")[1] || "" }] : [] };
        });
        const copiasGuardadas: any[] = Array.isArray(dadosCopias.copias) ? dadosCopias.copias : [];
        const copiaGuardada = copiasGuardadas.find((copia) => copia.instalacao && copia.instalacao !== instalacao()) || null;
        if (!copiaGuardada) {
          gravarConfig("sincronia_restauracao_decisao", "decidido");
          gravarConfig("sincronia_restauracao_de", "");
        } else {
          gravarConfig("sincronia_restauracao_de", String(copiaGuardada.criado_em || ""));
          marcarEstado("restauracao_disponivel", "Há uma cópia guardada na nuvem de outro computador. Nada foi enviado para não sobrescrever: restaure a cópia ou confirme começar do zero em Configurações, Só a Codaria, Cópia na nuvem.");
          try { const { registrarLogRemoto } = await import("@/lib/logs-remotos"); registrarLogRemoto("aviso", "caixa", "restauracao_disponivel", "Caixa novo vinculado com cópia guardada na nuvem; envio segurado até restaurar ou começar do zero", { copia_de: String(copiaGuardada.criado_em || "") }, { janelaDedupeMs: 30 * 60000 }); } catch { }
          return { estado: "restauracao_disponivel", pendentes: 0, restauracao_de: String(copiaGuardada.criado_em || "") };
        }
      }
    }
    enfileirarEventos();
    enfileirarSnapshot(forcar);
    const fila = db.prepare("SELECT * FROM sincronia_fila ORDER BY id").all() as any[];
    if (fila.length) {
      const dados = await chamar("/sincronia/enviar", {
        method: "POST",
        body: JSON.stringify({ instalacao: instalacao(), versao: versaoAtual, itens: fila.map((item) => ({ chave: item.chave, tipo: item.tipo, criado_em: item.criado_em, conteudo: JSON.parse(item.conteudo) })) }),
      });
      const aceitos: string[] = Array.isArray(dados.aceitos) ? dados.aceitos.map(String) : [];
      const agora = new Date().toISOString();
      for (const item of fila) {
        if (!aceitos.includes(item.chave)) continue;
        const conteudo = JSON.parse(item.conteudo);
        db.prepare("INSERT OR IGNORE INTO sincronia_registro(chave,tipo,enviado_em,detalhe) VALUES(?,?,?,?)").run(item.chave, item.tipo, agora, item.tipo === "eventos" ? `Registros ${conteudo.de} a ${conteudo.ate}` : "Cópia completa dos dados");
        db.prepare("DELETE FROM sincronia_fila WHERE chave=?").run(item.chave);
        if (item.tipo === "eventos") gravarConfig("sincronia_ultimo_evento", String(Math.max(Number(configValor("sincronia_ultimo_evento", "0")) || 0, conteudo.ate || 0)));
        if (item.tipo === "snapshot") { gravarConfig("sincronia_ultimo_snapshot", String(conteudo.hash || "")); gravarConfig("sincronia_snapshot_evento", String(conteudo.ate_evento || 0)); }
      }
      if (aceitos.length) { registrar("sincronia_enviada", null, `${aceitos.length} item(ns) enviado(s) para a nuvem`); try { const { registrarLogRemoto } = await import("@/lib/logs-remotos"); registrarLogRemoto("info", "caixa", "sincronia_enviada", `${aceitos.length} item(ns) de sincronia aceito(s) pelo CRM`, { aceitos: aceitos.length, destino: String(dados.destino || "desconhecido") }, { janelaDedupeMs: 5 * 60000 }); } catch { } }
    }
    await conferirVersao();
    await conferirAssinatura();
    gravarConfig("sincronia_ultima", new Date().toISOString());
    const pendentes = (db.prepare("SELECT COUNT(*) AS n FROM sincronia_fila").get() as { n: number }).n;
    marcarEstado(pendentes ? "aguardando_internet" : "sincronizado");
    return { estado: pendentes ? "aguardando_internet" : "sincronizado", pendentes };
  } catch (e) {
    const mensagem = e instanceof Error ? e.message : "Sem internet ou serviço fora do ar";
    db.prepare("UPDATE sincronia_fila SET tentativas=tentativas+1,ultimo_erro=?").run(mensagem.slice(0, 300));
    const pendentes = (db.prepare("SELECT COUNT(*) AS n FROM sincronia_fila").get() as { n: number }).n;
    marcarEstado("aguardando_internet", mensagem);
    try { const { registrarLogRemoto } = await import("@/lib/logs-remotos"); registrarLogRemoto("aviso", "caixa", "sincronia_falhou", mensagem, { pendentes }, { janelaDedupeMs: 5 * 60000 }); } catch { }
    return { estado: "aguardando_internet", pendentes, erro: mensagem };
  } finally {
    sincronizando = false;
  }
}
export function comecarDoZeroNaNuvem(usuarioId: number) {
  gravarConfig("sincronia_restauracao_decisao", "decidido");
  gravarConfig("sincronia_restauracao_de", "");
  marcarEstado("aguardando_internet", "");
  registrar("sincronia_comecar_do_zero", usuarioId, "Dono confirmou começar do zero neste computador; a próxima sincronia envia a cópia deste caixa por cima da guardada na nuvem");
  return { comecar_do_zero: true };
}
export type CopiaDaNuvem = { chave: string; criado_em: string; recebido_em: string; instalacao: string; tamanho_bytes: number; destino: string; deste_computador: boolean };

export async function listarCopiasDaNuvem(): Promise<CopiaDaNuvem[]> {
  if (!enderecoSincronia() || !chaveSincronia()) throw new Error("Configure o endereço e a chave de acesso da sincronia antes de ver as cópias");
  if (!enderecoValido(enderecoSincronia())) throw new Error("O endereço da sincronia precisa ser https");
  const dados = await chamar(`/sincronia/copias?instalacao=${encodeURIComponent(instalacao())}&limite=50`);
  const copias: any[] = Array.isArray(dados.copias) ? dados.copias : [];
  return copias.map((copia) => ({
    chave: String(copia.chave || ""),
    criado_em: String(copia.criado_em || ""),
    recebido_em: String(copia.recebido_em || copia.criado_em || ""),
    instalacao: String(copia.instalacao || ""),
    tamanho_bytes: Number(copia.tamanho_bytes) || 0,
    destino: String(copia.destino || ""),
    deste_computador: String(copia.instalacao || "") === instalacao(),
  })).filter((copia) => copia.chave);
}

export async function restaurarDaNuvem(usuarioId: number, chaveEscolhida = "") {
  if (!enderecoSincronia() || !chaveSincronia()) throw new Error("Configure o endereço e a chave de acesso da sincronia antes de restaurar");
  if (!enderecoValido(enderecoSincronia())) throw new Error("O endereço da sincronia precisa ser https");
  const emAndamento = (db.prepare("SELECT COUNT(*) AS n FROM mesas WHERE estado<>'livre'").get() as { n: number }).n;
  if (emAndamento > 0) throw new Error("Há comanda aberta ou aguardando liberação. A nuvem nunca sobrescreve a operação em andamento: encerre tudo e tente de novo.");
  const dados = await chamar(`/sincronia/ultimo?instalacao=${encodeURIComponent(instalacao())}${chaveEscolhida ? `&chave=${encodeURIComponent(chaveEscolhida)}` : ""}`);
  const snapshot = dados.snapshot;
  if (!snapshot?.conteudo_base64) throw new Error(chaveEscolhida ? "A cópia escolhida não foi encontrada na nuvem; nada foi alterado" : "Ainda não há cópia guardada na nuvem para este restaurante");
  const bytes = Buffer.from(String(snapshot.conteudo_base64), "base64");
  if (bytes.length < 100 || bytes.subarray(0, 15).toString() !== "SQLite format 3") throw new Error("A cópia que veio da nuvem não é um banco válido; nada foi alterado");
  const pasta = pastaDados();
  const pendente = path.join(pasta, "restauracao-pendente.db");
  writeFileSync(pendente, bytes);
  try {
    const conferencia = new DatabaseSync(pendente, { readOnly: true });
    const tabelas = (conferencia.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('usuarios','mesas','pedidos','configuracoes')").get() as { n: number }).n;
    conferencia.close();
    if (tabelas < 4) throw new Error("A cópia que veio da nuvem está incompleta; nada foi alterado");
  } catch (e) {
    try { unlinkSync(pendente); } catch { }
    throw e instanceof Error ? e : new Error("A cópia que veio da nuvem não pôde ser conferida; nada foi alterado");
  }
  // A copia traz a chave e a instalacao do computador antigo, que podem estar
  // revogadas. O caixa atual manda: chave, endereco e instalacao novos ficam.
  const preservadas: Record<string, string> = {
    sincronia_chave: configValor("sincronia_chave", ""),
    pagamentos_chave: configValor("pagamentos_chave", ""),
    sincronia_endereco: configValor("sincronia_endereco", ""),
    pagamentos_endereco: configValor("pagamentos_endereco", ""),
    sincronia_instalacao: instalacao(),
    sincronia_vinculo_automatico: configValor("sincronia_vinculo_automatico", ""),
    sincronia_ativa: configValor("sincronia_ativa", "sim"),
    sincronia_auto_ligada: configValor("sincronia_auto_ligada", ""),
    sincronia_restauracao_decisao: "decidido",
    sincronia_restauracao_de: "",
  };
  const pendenteDb = new DatabaseSync(pendente);
  try {
    const gravar = pendenteDb.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor");
    for (const [chave, valor] of Object.entries(preservadas)) if (valor || chave === "sincronia_restauracao_de") gravar.run(chave, valor);
    try { pendenteDb.exec("DELETE FROM sincronia_fila"); } catch { }
  } finally {
    pendenteDb.close();
  }
  gravarConfig("sincronia_restauracao_decisao", "decidido");
  gravarConfig("sincronia_restauracao_de", "");
  fazerBackup(true);
  registrar("restauracao_nuvem_preparada", usuarioId, `Cópia da nuvem de ${snapshot.criado_em || "data desconhecida"} preparada; vale ao reiniciar o sistema, com os dados atuais guardados em backup`);
  return { restauracao_pendente: true, de: snapshot.criado_em || "", chave: snapshot.chave || chaveEscolhida, instalacao: snapshot.instalacao || "", tamanho_bytes: Number(snapshot.tamanho_bytes) || bytes.length, existe_pendente: existsSync(pendente) };
}
let agendado = false;
export function agendarSincronia() {
  if (agendado) return;
  agendado = true;
  const rodar = () => { sincronizarAgora().catch(() => { }); };
  const inicial = setTimeout(rodar, 15000);
  if (typeof inicial.unref === "function") inicial.unref();
  const intervalo = setInterval(rodar, 60000);
  if (typeof intervalo.unref === "function") intervalo.unref();
}
