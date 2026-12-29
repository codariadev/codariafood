import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, unlinkSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import pacote from "../../package.json";
import { db, configValor, registrar, fazerBackup, hashPin, tokenDaComanda } from "@/lib/db";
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
  if (!forcar && ultimoMovimento <= (Number(configValor("sincronia_snapshot_evento", "0")) || 0) && configValor("sincronia_snapshot_config_pendente", "") !== "sim") return;
  const snapshotNaFila = db.prepare("SELECT id FROM sincronia_fila WHERE tipo='snapshot'").get();
  if (snapshotNaFila && !forcar) return;
  // Enviar agora forca copia nova a cada toque: snapshot velho ainda na
  // fila nao pode segurar o forcado (era o que fazia o segundo toque nao
  // gerar copia nova).
  if (snapshotNaFila && forcar) db.prepare("DELETE FROM sincronia_fila WHERE tipo='snapshot'").run();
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
// Espelho em tabelas: estado operacional completo (mesa aberta, comanda,
// pedido em andamento, turno aberto) e historico sobem linha a linha para o
// banco dedicado. Lista branca de colunas: login da equipe sobe com
// pin_hash/senha_hash (hash, nunca texto) para restaurar funcionando;
// token_hash e falhas/bloqueio de login nunca sobem; configuracoes sobem so
// chaves seguras (sem chave de sincronia/pagamentos nem senha mestre). A ordem e a de
// insercao na restauracao (mae antes da filha); exclusao usa a ordem inversa.
export const TABELAS_ESPELHO: [string, string[]][] = [
  ["usuarios", ["id", "nome", "papel", "pin_hash", "ativo", "criado_em", "login", "senha_hash", "origem_crm", "ponto_fixo"]],
  ["areas", ["id", "nome", "numero_inicial", "quantidade", "ativa"]],
  ["categorias", ["id", "nome", "ordem"]],
  ["itens", ["id", "categoria_id", "nome", "preco_centavos", "ativo", "opcionais", "retiradas", "estoque_quantidade", "estoque_minimo", "vai_cozinha"]],
  ["comandas", ["id", "mesa_numero", "aberta_por", "aberta_em", "versao", "checkout_em", "expira_em"]],
  ["mesas", ["id", "area_id", "numero", "estado", "aberta_por", "aberta_em", "checkout_por", "checkout_em", "checkout_total_centavos", "checkout_confirmado_por", "checkout_confirmado_em", "liberada_por", "liberada_em", "comanda_id", "aguardando_pagamento_pdv", "chamado_garcom_em", "tipo", "cliente_nome", "cliente_telefone", "cliente_endereco", "entrega_estado", "taxa_entrega_centavos", "couvert_pessoas", "couvert_valor_centavos", "checkout_formas_json"]],
  ["turnos_caixa", ["id", "aberto_por", "aberto_em", "fundo_centavos", "fechado_por", "fechado_em", "dinheiro_informado_centavos", "dinheiro_esperado_centavos", "diferenca_centavos", "couvert_centavos"]],
  ["pedidos", ["id", "mesa_numero", "garcom_id", "estado", "total_centavos", "feito_em", "preparo_em", "preparo_por", "finalizado_em", "finalizado_por", "entregue_em", "entregue_por", "cliente_uuid", "origem"]],
  ["pedido_itens", ["id", "pedido_id", "item_id", "nome", "preco_centavos", "quantidade", "opcionais", "retiradas", "observacao", "vai_cozinha"]],
  ["pagamentos", ["id", "mesa_numero", "comanda_id", "subtotal_centavos", "desconto_centavos", "acrescimo_centavos", "total_centavos", "forma", "recebido_centavos", "troco_centavos", "itens_adicionados", "usuario_id", "criado_em", "turno_id", "taxa_entrega_centavos", "couvert_centavos"]],
  ["pagamentos_formas", ["id", "pagamento_id", "forma", "valor_centavos", "recebido_centavos"]],
  ["movimentacoes_caixa", ["id", "turno_id", "tipo", "valor_centavos", "motivo", "usuario_id", "criado_em"]],
  ["repasses_pagos", ["id", "garcom_id", "periodo", "inicio", "fim", "valor_centavos", "pago_por", "pago_em"]],
  ["despesas", ["id", "descricao", "valor_centavos", "vencimento", "paga", "paga_em", "criado_por", "criado_em"]],
  ["eventos", ["id", "tipo", "usuario_id", "detalhe", "criado_em"]],
  ["configuracoes", ["id", "chave", "valor"]],
];
const CONFIG_NUNCA_SOBE = ["sincronia_chave", "pagamentos_chave", "senha_mestre_hash", "sincronia_instalacao"];
const TETO_LINHAS_ESPELHO = 500;
function hashLinhaEspelho(linha: Record<string, unknown>) {
  const ordenada: Record<string, unknown> = {};
  for (const chave of Object.keys(linha).sort()) ordenada[chave] = linha[chave] ?? null;
  return createHash("sha256").update(JSON.stringify(ordenada)).digest("hex");
}
function garantirEstadoEspelho() {
  db.exec("CREATE TABLE IF NOT EXISTS sincronia_espelho_estado (tabela TEXT NOT NULL, id_local INTEGER NOT NULL, hash TEXT NOT NULL, PRIMARY KEY(tabela,id_local))");
}
// Devolve true se o lote encheu o teto e sobrou diferenca para o proximo.
function enfileirarEspelho() {
  garantirEstadoEspelho();
  if (db.prepare("SELECT id FROM sincronia_fila WHERE tipo='espelho'").get()) return false;
  const estado = new Map<string, string>();
  for (const linha of db.prepare("SELECT tabela,id_local,hash FROM sincronia_espelho_estado").all() as any[]) estado.set(`${linha.tabela}:${linha.id_local}`, linha.hash);
  const tabelas: Record<string, { linhas: any[]; excluidos: number[] }> = {};
  let total = 0;
  for (const [tabela, colunas] of TABELAS_ESPELHO) {
    const filtro = tabela === "eventos" ? " WHERE tipo NOT LIKE 'sincronia%'" : tabela === "configuracoes" ? ` WHERE chave NOT IN (${CONFIG_NUNCA_SOBE.map((c) => `'${c}'`).join(",")}) AND chave NOT LIKE 'senha_mestre%'` : "";
    const selecao = tabela === "configuracoes" ? "rowid AS id,chave,valor" : colunas.join(",");
    const linhas = db.prepare(`SELECT ${selecao} FROM ${tabela}${filtro} ORDER BY ${tabela === "configuracoes" ? "chave" : "id"}`).all() as any[];
    const idsAtuais = new Set<number>();
    const mudadas: any[] = [];
    for (const linha of linhas) {
      idsAtuais.add(linha.id);
      if (tabela === "configuracoes" || estado.get(`${tabela}:${linha.id}`) !== hashLinhaEspelho(linha)) mudadas.push(linha);
    }
    const excluidos: number[] = [];
    for (const chave of tabela === "configuracoes" ? [] : estado.keys()) {
      if (!chave.startsWith(`${tabela}:`)) continue;
      const idLocal = Number(chave.slice(tabela.length + 1));
      if (!idsAtuais.has(idLocal)) excluidos.push(idLocal);
    }
    if (!mudadas.length && !excluidos.length) continue;
    const espaco = TETO_LINHAS_ESPELHO - total;
    if (espaco <= 0) return true;
    const linhasLote = mudadas.slice(0, espaco);
    const excluidosLote = excluidos.slice(0, espaco - linhasLote.length);
    tabelas[tabela] = { linhas: linhasLote, excluidos: excluidosLote };
    total += linhasLote.length + excluidosLote.length;
    if (linhasLote.length < mudadas.length || excluidosLote.length < excluidos.length) {
      const sequenciaCheia = (Number(configValor("sincronia_espelho_sequencia", "0")) || 0) + 1;
      gravarConfig("sincronia_espelho_sequencia", String(sequenciaCheia));
      enfileirar(`espelho:${instalacao()}:${sequenciaCheia}`, "espelho", { versao_estrutura: 3, sequencia: sequenciaCheia, gerado_em: new Date().toISOString(), tabelas });
      return true;
    }
  }
  if (!total) return false;
  const sequencia = (Number(configValor("sincronia_espelho_sequencia", "0")) || 0) + 1;
  gravarConfig("sincronia_espelho_sequencia", String(sequencia));
  enfileirar(`espelho:${instalacao()}:${sequencia}`, "espelho", { versao_estrutura: 3, sequencia, gerado_em: new Date().toISOString(), tabelas });
  return total >= TETO_LINHAS_ESPELHO;
}
// O estado local so avanca quando o CRM aceita a chave do lote.
function aplicarEstadoEspelho(conteudo: any) {
  garantirEstadoEspelho();
  const tabelas = conteudo?.tabelas && typeof conteudo.tabelas === "object" ? conteudo.tabelas : {};
  db.exec("BEGIN IMMEDIATE");
  try {
    const gravar = db.prepare("INSERT INTO sincronia_espelho_estado(tabela,id_local,hash) VALUES(?,?,?) ON CONFLICT(tabela,id_local) DO UPDATE SET hash=excluded.hash");
    const apagar = db.prepare("DELETE FROM sincronia_espelho_estado WHERE tabela=? AND id_local=?");
    for (const [tabela, parte] of Object.entries<any>(tabelas)) {
      for (const linha of Array.isArray(parte?.linhas) ? parte.linhas : []) gravar.run(tabela, linha.id, hashLinhaEspelho(linha));
      for (const idLocal of Array.isArray(parte?.excluidos) ? parte.excluidos : []) apagar.run(tabela, idLocal);
    }
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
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
  if (sincronizando && forcar) {
    // Enviar agora durante uma sincronia de fundo espera ela terminar e
    // roda de verdade, em vez de responder sem forcar a copia nova.
    for (let espera = 0; espera < 50 && sincronizando; espera++) await new Promise((resolve) => setTimeout(resolve, 200));
  }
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
    let espelhoLoteCheio = false;
    try { espelhoLoteCheio = enfileirarEspelho(); gravarConfig("sincronia_espelho_erro", ""); }
    catch (e) { gravarConfig("sincronia_espelho_erro", (e instanceof Error ? e.message : "Falha ao montar o espelho em tabelas").slice(0, 300)); }
    const fila = db.prepare("SELECT * FROM sincronia_fila ORDER BY id").all() as any[];
    if (fila.length) {
      let aceitosTotal = 0;
      let destino = "desconhecido";
      const enviarItens = async (itens: any[]) => {
        const dados = await chamar("/sincronia/enviar", {
          method: "POST",
          body: JSON.stringify({ instalacao: instalacao(), versao: versaoAtual, itens: itens.map((item) => ({ chave: item.chave, tipo: item.tipo, criado_em: item.criado_em, conteudo: JSON.parse(item.conteudo) })) }),
        });
        if (dados.destino) destino = String(dados.destino);
        const aceitos: string[] = Array.isArray(dados.aceitos) ? dados.aceitos.map(String) : [];
        const agora = new Date().toISOString();
        for (const item of itens) {
          if (!aceitos.includes(item.chave)) continue;
          const conteudo = JSON.parse(item.conteudo);
          db.prepare("INSERT OR IGNORE INTO sincronia_registro(chave,tipo,enviado_em,detalhe) VALUES(?,?,?,?)").run(item.chave, item.tipo, agora, item.tipo === "eventos" ? `Registros ${conteudo.de} a ${conteudo.ate}` : item.tipo === "espelho" ? `Tabelas do restaurante, sequência ${conteudo.sequencia || ""}`.trim() : "Cópia completa dos dados");
          db.prepare("DELETE FROM sincronia_fila WHERE chave=?").run(item.chave);
          if (item.tipo === "eventos") gravarConfig("sincronia_ultimo_evento", String(Math.max(Number(configValor("sincronia_ultimo_evento", "0")) || 0, conteudo.ate || 0)));
          if (item.tipo === "snapshot") { gravarConfig("sincronia_snapshot_config_pendente", ""); gravarConfig("sincronia_ultimo_snapshot", String(conteudo.hash || "")); gravarConfig("sincronia_snapshot_evento", String(conteudo.ate_evento || 0)); }
          if (item.tipo === "espelho") aplicarEstadoEspelho(conteudo);
        }
        return aceitos.length;
      };
      const principais = fila.filter((item) => item.tipo !== "espelho");
      if (principais.length) aceitosTotal += await enviarItens(principais);
      // Espelho vai em envio separado: falha dele fica na fila e nunca derruba
      // eventos nem snapshot, que ja foram aceitos acima.
      for (const item of fila.filter((linha) => linha.tipo === "espelho")) {
        try { aceitosTotal += await enviarItens([item]); gravarConfig("sincronia_espelho_erro", ""); }
        catch (e) {
          const mensagem = e instanceof Error ? e.message : "Falha ao enviar o espelho em tabelas";
          gravarConfig("sincronia_espelho_erro", mensagem.slice(0, 300));
          db.prepare("UPDATE sincronia_fila SET tentativas=tentativas+1,ultimo_erro=? WHERE chave=?").run(mensagem.slice(0, 300), item.chave);
          try { const { registrarLogRemoto } = await import("@/lib/logs-remotos"); registrarLogRemoto("aviso", "caixa", "espelho_falhou", mensagem, {}, { janelaDedupeMs: 5 * 60000 }); } catch { }
        }
      }
      if (aceitosTotal) { registrar("sincronia_enviada", null, `${aceitosTotal} item(ns) enviado(s) para a nuvem`); try { const { registrarLogRemoto } = await import("@/lib/logs-remotos"); registrarLogRemoto("info", "caixa", "sincronia_enviada", `${aceitosTotal} item(ns) de sincronia aceito(s) pelo CRM`, { aceitos: aceitosTotal, destino }, { janelaDedupeMs: 5 * 60000 }); } catch { } }
      // Lote cheio aceito: drena o restante sem esperar o ciclo de 60s.
      if (espelhoLoteCheio && !db.prepare("SELECT id FROM sincronia_fila WHERE tipo='espelho'").get()) agendarSincroniaAposAcao(3000);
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
// Gatilho do Atualizar: antes de trocar o codigo, verifica a fila e
// sincroniza o que estiver pendente (eventos, snapshot e espelho em
// tabelas), para a versao nova voltar de onde parou com a nuvem em dia.
// Sem sincronia ativa/vinculo nao ha para onde enviar: nao trava a
// atualizacao, os dados locais ficam guardados no caixa de qualquer forma.
export async function sincronizarAntesDeAtualizar() {
  const pendentesNaFila = () => (db.prepare("SELECT COUNT(*) AS n FROM sincronia_fila").get() as { n: number }).n;
  const antes = pendentesNaFila();
  let resultado: any = await sincronizarAgora();
  // sincronizarAgora enfileira o que mudou e envia; lote cheio do espelho
  // ou sincronia ja em andamento pede mais uma rodada para drenar.
  for (let rodada = 0; rodada < 4 && resultado.pendentes > 0 && resultado.estado !== "desligada" && resultado.estado !== "erro"; rodada++) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    resultado = await sincronizarAgora();
  }
  const pendentes = pendentesNaFila();
  const semDestino = resultado.estado === "desligada" || resultado.estado === "erro" || resultado.estado === "restauracao_disponivel";
  return {
    estado: resultado.estado,
    pendentes_antes: antes,
    pendentes,
    sincronizado: pendentes === 0 && !semDestino,
    sem_destino: semDestino,
    erro: resultado.erro || "",
  };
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
    const integridade = (conferencia.prepare("PRAGMA integrity_check").get() as { integrity_check: string }).integrity_check;
    if (integridade !== "ok") throw new Error("A cópia que veio da nuvem falhou na conferência de integridade; nada foi alterado");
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
    primeiro_uso_concluido: "sim",
  };
  const pendenteDb = new DatabaseSync(pendente);
  try {
    const gravar = pendenteDb.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor");
    for (const [chave, valor] of Object.entries(preservadas)) if (valor || chave === "sincronia_restauracao_de") gravar.run(chave, valor);
    try { pendenteDb.exec("DELETE FROM sincronia_fila"); } catch { }
    try { pendenteDb.exec("DELETE FROM sincronia_espelho_estado"); } catch { }
    gravar.run("sincronia_ultimo_snapshot", "");
    gravar.run("sincronia_snapshot_evento", "0");
  } finally {
    pendenteDb.close();
  }
  gravarConfig("sincronia_restauracao_decisao", "decidido");
  gravarConfig("sincronia_restauracao_de", "");
  fazerBackup(true);
  registrar("restauracao_nuvem_preparada", usuarioId, `Cópia da nuvem de ${snapshot.criado_em || "data desconhecida"} preparada; vale ao reiniciar o sistema, com os dados atuais guardados em backup`);
  return { restauracao_pendente: true, de: snapshot.criado_em || "", chave: snapshot.chave || chaveEscolhida, instalacao: snapshot.instalacao || "", tamanho_bytes: Number(snapshot.tamanho_bytes) || bytes.length, existe_pendente: existsSync(pendente) };
}
// Restauracao principal: monta o banco a partir das tabelas espelho do banco
// dedicado. O pendente nasce de copia do banco atual, entao configuracoes,
// vinculo, chave e instalacao deste caixa ficam; so as tabelas espelhadas sao
// substituidas. Equipe volta com pin_hash/senha_hash do espelho e entra com a
// mesma credencial, sem o dono redefinir nada. So o dono origem_crm e do
// vinculo atual deste caixa (login feito pelo CRM): o espelho nunca o
// sobrescreve. Mesa aberta volta aberta, com comanda e itens.
// Vale ao reiniciar, igual ao snapshot, com backup do atual.
export async function restaurarDasTabelas(usuarioId: number) {
  if (!enderecoSincronia() || !chaveSincronia()) throw new Error("Configure o endereço e a chave de acesso da sincronia antes de restaurar");
  if (!enderecoValido(enderecoSincronia())) throw new Error("O endereço da sincronia precisa ser https");
  const emAndamento = (db.prepare("SELECT COUNT(*) AS n FROM mesas WHERE estado<>'livre'").get() as { n: number }).n;
  if (emAndamento > 0) throw new Error("Há comanda aberta ou aguardando liberação neste computador. A nuvem nunca sobrescreve a operação em andamento: encerre tudo e tente de novo.");
  const dados = await chamar(`/sincronia/espelho?instalacao=${encodeURIComponent(instalacao())}`);
  const espelho = dados.espelho;
  const tabelas = espelho?.tabelas && typeof espelho.tabelas === "object" ? espelho.tabelas : null;
  if (!tabelas || !Array.isArray(tabelas.usuarios?.linhas) || !tabelas.usuarios.linhas.length || !Array.isArray(tabelas.mesas?.linhas) || !tabelas.mesas.linhas.length) throw new Error("Ainda não há tabelas guardadas no banco dedicado para este restaurante; nada foi alterado. Use a cópia completa (reserva) se ela existir.");
  const donoAtual = db.prepare("SELECT * FROM usuarios WHERE origem_crm=1 ORDER BY id LIMIT 1").get() as any;
  const pasta = pastaDados();
  const pendente = path.join(pasta, "restauracao-pendente.db");
  try { unlinkSync(pendente); } catch { }
  db.exec(`VACUUM INTO '${pendente.replace(/'/g, "''")}'`);
  const contagens: Record<string, number> = {};
  let equipeComCredencial = 0;
  const pendenteDb = new DatabaseSync(pendente);
  try {
    pendenteDb.exec("PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE");
    for (const [tabela] of [...TABELAS_ESPELHO].reverse()) if (tabela !== "configuracoes") pendenteDb.exec(`DELETE FROM ${tabela}`);
    for (const [tabela, colunas] of TABELAS_ESPELHO) {
      const info = pendenteDb.prepare(`PRAGMA table_info(${tabela})`).all() as { name: string; notnull: number; dflt_value: string | null }[];
      const existentes = new Set(info.map((c) => c.name));
      const obrigatorias = new Set(info.filter((c) => c.notnull && c.dflt_value === null).map((c) => c.name));
      const linhas: any[] = Array.isArray(tabelas[tabela]?.linhas) ? tabelas[tabela].linhas : [];
      contagens[tabela] = linhas.length;
      for (const linha of linhas) {
        if (tabela === "configuracoes") {
          const chave = String(linha?.chave || "");
          if (!chave || CONFIG_NUNCA_SOBE.includes(chave) || chave.startsWith("senha_mestre")) continue;
          pendenteDb.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(chave, String(linha?.valor ?? ""));
          continue;
        }
        const colunasUso = colunas.filter((coluna) => existentes.has(coluna) && !(obrigatorias.has(coluna) && (linha?.[coluna] === undefined || linha?.[coluna] === null)));
        const valores = colunasUso.map((coluna) => {
          const valor = linha?.[coluna];
          return valor === undefined || typeof valor === "object" && valor !== null ? null : valor;
        });
        pendenteDb.prepare(`INSERT INTO ${tabela}(${colunasUso.join(",")}) VALUES(${colunasUso.map(() => "?").join(",")})`).run(...valores);
      }
    }
    // Equipe restaurada mantem pin_hash/senha_hash do espelho: entra com a
    // mesma credencial. So falhas/bloqueio de login zeram.
    pendenteDb.exec("UPDATE usuarios SET login_falhas=0,login_bloqueado_ate=NULL");
    equipeComCredencial = (pendenteDb.prepare("SELECT COUNT(*) AS n FROM usuarios").get() as { n: number }).n;
    // Dono vinculado ao CRM neste caixa mantem login e credencial: sobrepoe na
    // linha de mesmo login do espelho, ou entra como linha nova se nao houver.
    if (donoAtual) {
      const mesmoLogin = donoAtual.login ? pendenteDb.prepare("SELECT id FROM usuarios WHERE lower(login)=lower(?)").get(donoAtual.login) as { id: number } | undefined : undefined;
      if (mesmoLogin) {
        pendenteDb.prepare("UPDATE usuarios SET nome=?,papel='dono',ativo=1,pin_hash=?,senha_hash=?,origem_crm=1,login_falhas=0,login_bloqueado_ate=NULL WHERE id=?").run(donoAtual.nome, donoAtual.pin_hash, donoAtual.senha_hash, mesmoLogin.id);
      } else {
        // Dono origem_crm do espelho com outro login e do vinculo antigo: a
        // linha fica para o historico, mas sem acesso e sem origem_crm.
        for (const antigo of pendenteDb.prepare("SELECT id FROM usuarios WHERE origem_crm=1").all() as { id: number }[]) {
          pendenteDb.prepare("UPDATE usuarios SET origem_crm=0,pin_hash=?,senha_hash=NULL WHERE id=?").run(hashPin(randomBytes(24).toString("hex")), antigo.id);
        }
        const idLivre = pendenteDb.prepare("SELECT id FROM usuarios WHERE id=?").get(donoAtual.id) ? (pendenteDb.prepare("SELECT COALESCE(MAX(id),0)+1 AS id FROM usuarios").get() as { id: number }).id : donoAtual.id;
        pendenteDb.prepare("INSERT INTO usuarios(id,nome,papel,pin_hash,ativo,criado_em,login,senha_hash,origem_crm,ponto_fixo) VALUES(?,?, 'dono',?,1,?,?,?,?,0)").run(idLivre, donoAtual.nome, donoAtual.pin_hash, donoAtual.criado_em, donoAtual.login, donoAtual.senha_hash, 1);
      }
    }
    // Token de comanda nao sobe: regenera o hash com o segredo deste caixa
    // para o QR novo da mesa aberta funcionar; o QR antigo nao vale mais.
    for (const comanda of pendenteDb.prepare("SELECT id,versao FROM comandas").all() as any[]) {
      pendenteDb.prepare("UPDATE comandas SET token_hash=? WHERE id=?").run(createHash("sha256").update(tokenDaComanda(comanda)).digest("hex"), comanda.id);
    }
    // Tablet vinculado e credencial local do caixa antigo: revincular.
    try { pendenteDb.exec("DELETE FROM tablets_mesa"); } catch { }
    pendenteDb.exec("DELETE FROM sincronia_fila");
    try { pendenteDb.exec("DELETE FROM sincronia_espelho_estado"); } catch { }
    const gravar = pendenteDb.prepare("INSERT INTO configuracoes(chave,valor) VALUES(?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor");
    gravar.run("sincronia_restauracao_decisao", "decidido");
    gravar.run("sincronia_restauracao_de", "");
    gravar.run("primeiro_uso_concluido", "sim");
    const violacoes = pendenteDb.prepare("PRAGMA foreign_key_check").all() as any[];
    if (violacoes.length) throw new Error(`As tabelas guardadas estão incompletas (${violacoes.length} referência(s) sem a linha mãe, ex.: ${violacoes[0].table}); nada foi alterado. Aguarde a sincronia terminar ou use a cópia completa (reserva).`);
    pendenteDb.exec("COMMIT");
  } catch (e) {
    try { pendenteDb.exec("ROLLBACK"); } catch { }
    pendenteDb.close();
    try { unlinkSync(pendente); } catch { }
    throw e instanceof Error ? e : new Error("A restauração pelas tabelas não pôde ser montada; nada foi alterado");
  }
  pendenteDb.close();
  gravarConfig("sincronia_restauracao_decisao", "decidido");
  gravarConfig("sincronia_restauracao_de", "");
  fazerBackup(true);
  registrar("restauracao_tabelas_preparada", usuarioId, `Restauração pelas tabelas do banco dedicado de ${espelho.gerado_em || "data desconhecida"} preparada; vale ao reiniciar o sistema, com os dados atuais guardados em backup. Equipe restaurada com a mesma credencial; dono do vinculo atual preservado.`);
  return { restauracao_pendente: true, origem: "tabelas", de: espelho.gerado_em || "", instalacao: espelho.instalacao || "", tabelas: contagens, equipe_com_credencial: equipeComCredencial, existe_pendente: existsSync(pendente) };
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
let timerAposAcao: ReturnType<typeof setTimeout> | null = null;
// Tempo real: acao que muda a operacao agenda a sincronia com debounce de
// 2,5s, sem travar quem clicou. O ciclo de 60s continua como reserva.
export function agendarSincroniaAposAcao(atrasoMs = 2500) {
  if (timerAposAcao) clearTimeout(timerAposAcao);
  timerAposAcao = setTimeout(() => { timerAposAcao = null; sincronizarAgora().catch(() => { }); }, atrasoMs);
  if (typeof timerAposAcao.unref === "function") timerAposAcao.unref();
}
