import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { db, usuarioDaRequisicao } from "@/lib/db";
import { buildAtual, sincronizarAntesDeAtualizar, versaoAtual } from "@/lib/sincronia";
import { registrarLogRemoto } from "@/lib/logs-remotos";

const MANIFESTO_PADRAO = "https://raw.githubusercontent.com/codariadev/codariafood/main/atualizacao.json";

function pastas() {
  const raiz = process.cwd();
  const dados = process.env.CODARIAFOOD_DATA_DIR || path.join(raiz, "data");
  return { raiz, dados };
}

function manifestoUrl() {
  const { raiz, dados } = pastas();
  if (process.env.CODARIAFOOD_ATUALIZACAO_URL) return process.env.CODARIAFOOD_ATUALIZACAO_URL;
  try {
    const cfg = JSON.parse(readFileSync(path.join(dados, "config-atualizacao.json"), "utf8"));
    if (cfg?.url) return String(cfg.url);
  } catch { }
  try {
    const local = JSON.parse(readFileSync(path.join(raiz, "atualizacao.json"), "utf8"));
    if (local?.manifesto_url) return String(local.manifesto_url);
  } catch { }
  return MANIFESTO_PADRAO;
}

function compararVersoes(a: string, b: string) {
  const pa = a.split(".").map((n) => Number(n) || 0);
  const pb = b.split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  }
  return 0;
}

function statusGravado() {
  try {
    return JSON.parse(readFileSync(path.join(pastas().dados, "atualizacao-status.json"), "utf8"));
  } catch {
    return null;
  }
}

function somenteDono(req: NextRequest) {
  const usuario = usuarioDaRequisicao(req);
  return usuario?.papel === "dono" ? usuario : null;
}

function operacaoAtual() {
  try {
    const mesas = Number((db.prepare("SELECT COUNT(*) AS n FROM mesas WHERE estado <> 'livre'").get() as any)?.n || 0);
    const pedidos = Number((db.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE estado IN ('feito','preparo','finalizado')").get() as any)?.n || 0);
    return { mesas, pedidos, aberta: mesas > 0 || pedidos > 0 };
  } catch {
    return { mesas: 0, pedidos: 0, aberta: false };
  }
}

function textoOperacao(operacao: { mesas: number; pedidos: number }) {
  const partes = [];
  if (operacao.mesas > 0) partes.push(`${operacao.mesas} mesa(s)/comanda(s) aberta(s)`);
  if (operacao.pedidos > 0) partes.push(`${operacao.pedidos} pedido(s) em andamento`);
  return partes.join(" e ");
}

// Status gravado de versao que ja entrou (ou de tentativa antiga) nao pode
// ficar na tela como texto verde/erro eterno competindo com o banner.
function statusNormalizado() {
  const status = statusGravado();
  if (!status) return null;
  const versaoNova = String(status.versao_nova || "");
  if (status.estado === "pronta" && versaoNova && compararVersoes(versaoNova, versaoAtual) <= 0) return null;
  if (status.estado === "erro" && versaoNova && compararVersoes(versaoNova, versaoAtual) <= 0) return null;
  if (status.estado === "concluida") {
    const idadeMs = Date.now() - new Date(String(status.em || "")).getTime();
    if (String(status.versao_atual || "") !== versaoAtual || !(idadeMs >= 0 && idadeMs < 24 * 60 * 60000)) return null;
  }
  if (status.estado === "pronta") {
    const operacao = operacaoAtual();
    return {
      ...status,
      operacao,
      detalhe: operacao.aberta
        ? `Atualização ${versaoNova} baixada e conferida. Há ${textoOperacao(operacao)}: toque em Atualizar agora e confirme para atualizar mesmo assim (mesas e pedidos ficam guardados), ou ela entra sozinha ao encerrar e reabrir pelo atalho.`
        : `Atualização ${versaoNova} baixada e conferida. Toque em Atualizar agora ou ela entra sozinha ao encerrar e reabrir pelo atalho.`,
    };
  }
  return status;
}

export async function GET(req: NextRequest) {
  if (!somenteDono(req)) return NextResponse.json({ erro: "Só o dono pode ver atualização do sistema" }, { status: 403 });
  const base = { versao_atual: versaoAtual, build_atual: buildAtual, status: statusNormalizado(), operacao: operacaoAtual() };
  if (base.status?.estado === "erro") registrarLogRemoto("erro", "caixa", "atualizacao_falhou", String(base.status.detalhe_tecnico || base.status.detalhe || "Atualização falhou"), { versao_atual: versaoAtual, versao_nova: String(base.status.versao || "") }, { janelaDedupeMs: 30 * 60000 });
  if (req.nextUrl.searchParams.get("status") === "1") return NextResponse.json(base);
  try {
    const semCache = (url: string) => `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
    let resposta = await fetch(semCache(manifestoUrl()), { signal: AbortSignal.timeout(12000), cache: "no-store" });
    if (!resposta.ok && manifestoUrl().includes("/main/atualizacao.json")) {
      resposta = await fetch(semCache(manifestoUrl().replace("/main/", "/fix/windows-descoberta-caixa/")), { signal: AbortSignal.timeout(12000), cache: "no-store" });
    }
    if (!resposta.ok) throw new Error(`canal respondeu ${resposta.status}`);
    const m = await resposta.json();
    const prontaVersao = base.status?.estado === "pronta" ? String(base.status.versao_nova || "") : "";
    const disponivel = compararVersoes(String(m.versao || "0"), versaoAtual) > 0 ||
      (String(m.versao || "") === versaoAtual && String(m.build_id || "") !== buildAtual && buildAtual !== "desenvolvimento") ||
      Boolean(prontaVersao && compararVersoes(prontaVersao, versaoAtual) > 0);
    return NextResponse.json({
      ...base,
      verificou: true,
      disponivel,
      versao_nova: disponivel ? String(m.versao || prontaVersao) : "",
      build_novo: disponivel ? String(m.build_id || "") : "",
      notas: disponivel ? String(m.notas || "") : "",
      silenciosa: true,
      pronta: base.status?.estado === "pronta",
    });
  } catch (erro) {
    registrarLogRemoto("aviso", "caixa", "atualizacao_verificacao_falhou", erro instanceof Error ? erro.message : "Não consegui verificar atualização", { versao_atual: versaoAtual }, { janelaDedupeMs: 30 * 60000 });
    const prontaVersao = base.status?.estado === "pronta" ? String(base.status.versao_nova || "") : "";
    const prontaAplicavel = Boolean(prontaVersao && compararVersoes(prontaVersao, versaoAtual) > 0);
    return NextResponse.json({
      ...base,
      verificou: false,
      disponivel: prontaAplicavel,
      versao_nova: prontaAplicavel ? prontaVersao : "",
      pronta: prontaAplicavel,
      aviso: prontaAplicavel ? "" : "Não consegui verificar atualização agora (sem internet ou canal fora do ar). O sistema continua operando normalmente.",
    });
  }
}

export async function POST(req: NextRequest) {
  if (!somenteDono(req)) return NextResponse.json({ erro: "Só o dono pode atualizar o sistema" }, { status: 403 });
  const corpo = await req.json().catch(() => ({}));
  const confirmouOperacaoAberta = corpo?.confirmou_operacao_aberta === true;
  const operacao = operacaoAtual();
  if (operacao.aberta && !confirmouOperacaoAberta) {
    return NextResponse.json({
      aguardando: true,
      precisa_confirmar: true,
      operacao,
      detalhe: `Há ${textoOperacao(operacao)}. A atualização troca só o código: mesas, pedidos e login ficam guardados no banco deste caixa, com cópia de segurança antes da troca. O sistema fica fora do ar por cerca de 1 minuto. Confirme para atualizar mesmo assim, ou ela entra sozinha ao encerrar e reabrir pelo atalho.`,
    }, { status: 409 });
  }
  // Gatilho: sincroniza pendencias antes de trocar o codigo. Se nao
  // conseguir (sem internet, por exemplo), segura a atualizacao e o dono
  // decide: tentar de novo ou atualizar mesmo assim, sem perder o local.
  const confirmouSemSincronizar = corpo?.confirmou_sem_sincronizar === true;
  const sincronia = await sincronizarAntesDeAtualizar().catch((erro) => ({ estado: "aguardando_internet", pendentes_antes: 0, pendentes: 1, sincronizado: false, sem_destino: false, erro: erro instanceof Error ? erro.message : "Falha ao sincronizar" }));
  if (!sincronia.sincronizado && !sincronia.sem_destino && sincronia.pendentes > 0 && !confirmouSemSincronizar) {
    return NextResponse.json({
      aguardando: true,
      precisa_sincronizar: true,
      sincronia,
      operacao,
      detalhe: `Antes de atualizar, tentei sincronizar e ainda há ${sincronia.pendentes} item(ns) pendente(s) para a nuvem${sincronia.erro ? ` (${sincronia.erro})` : ""}. Confira a internet e toque em Sincronizar e atualizar, ou atualize mesmo assim: os dados deste caixa ficam guardados e a sincronia continua depois da atualização.`,
    }, { status: 409 });
  }
  const { raiz, dados } = pastas();
  const origemAtualizador = path.join(raiz, "scripts", "atualizar-sistema.mjs");
  const origemEncerrar = path.join(raiz, "scripts", "encerrar-servidor-antigo.mjs");
  if (!existsSync(origemAtualizador) || !existsSync(origemEncerrar)) {
    registrarLogRemoto("erro", "caixa", "atualizacao_sem_atualizador", "Atualização pedida em instalação sem o atualizador interno", { versao_atual: versaoAtual });
    return NextResponse.json({ erro: "Esta instalação ainda não tem o atualizador interno. Instale a versão com atualização pelo sistema uma única vez." }, { status: 400 });
  }
  const pasta = path.join(dados, "atualizacoes");
  mkdirSync(pasta, { recursive: true });
  cpSync(origemAtualizador, path.join(pasta, "atualizar-sistema.mjs"));
  cpSync(origemEncerrar, path.join(pasta, "encerrar-servidor-antigo.mjs"));
  const origemFirewall = path.join(raiz, "scripts", "firewall.mjs");
  if (existsSync(origemFirewall)) cpSync(origemFirewall, path.join(pasta, "firewall.mjs"));
  // Lancador intermediario que sai na hora: o atualizador nao pode ser
  // filho do servidor, porque ele precisa encerrar o servidor e o
  // supervisor sem ser encerrado junto na mesma arvore de processos.
  const lancador = [
    "const { spawn } = require('node:child_process');",
    "const args = JSON.parse(process.env.CODARIAFOOD_ATUALIZADOR_ARGS || '[]');",
    "const filho = spawn(process.execPath, args, { cwd: process.env.CODARIAFOOD_ATUALIZADOR_CWD, stdio: 'ignore', detached: true, windowsHide: true, env: process.env });",
    "filho.unref();",
  ].join("\n");
  const argsAtualizador = [path.join(pasta, "atualizar-sistema.mjs"), "--raiz", raiz, "--dados", dados, "--url", manifestoUrl(), ...(confirmouOperacaoAberta ? ["--permitir-operacao-aberta"] : [])];
  // No Linux o servidor roda dentro do servico systemd do CodariaFood.
  // Filho comum fica no mesmo grupo do servico: ao parar o servico para
  // trocar os arquivos, o systemd encerra o atualizador junto e a tela
  // volta para o botao em loop. Unidade transitoria propria escapa disso.
  if (process.platform === "linux") {
    const unidade = spawnSync("systemd-run", ["--user", "--collect", "--quiet", `--unit=codariafood-atualizacao-${Date.now()}`, `--working-directory=${pasta}`, process.execPath, ...argsAtualizador], { encoding: "utf8", timeout: 15000, env: { ...process.env, CODARIAFOOD_ATUALIZACAO_MANUAL: "1" } });
    if (unidade.status === 0) return NextResponse.json({ iniciada: true, detalhe: "Atualização iniciada. O sistema vai baixar, trocar os arquivos sem tocar nos dados e reabrir na versão nova." });
  }
  const filho = spawn(process.execPath, ["-e", lancador], {
    cwd: pasta,
    stdio: "ignore",
    detached: true,
    windowsHide: true,
    env: {
      ...process.env,
      CODARIAFOOD_ATUALIZACAO_MANUAL: "1",
      CODARIAFOOD_ATUALIZADOR_CWD: pasta,
      CODARIAFOOD_ATUALIZADOR_ARGS: JSON.stringify(argsAtualizador),
    },
  });
  filho.unref();
  return NextResponse.json({ iniciada: true, detalhe: "Atualização iniciada. O sistema vai baixar, trocar os arquivos sem tocar nos dados e reabrir na versão nova." });
}
