import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { comCorsApp, respostaPreflightApp } from "@/lib/cors-app";
import { enderecoCaixaRedeLocal } from "@/lib/rede-local";

export const dynamic = "force-dynamic";

function anterioresApk(raiz: string) {
  const pasta = path.join(raiz, ".atualizacao");
  try {
    return readdirSync(pasta)
      .filter((nome) => nome === "anterior" || nome.startsWith("anterior-"))
      .map((nome) => path.join(pasta, nome))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
      .map((anterior) => path.join(anterior, "public", "downloads", "codariafood-garcom.apk"));
  } catch { return []; }
}

function candidatos() {
  const raiz = process.cwd();
  return [
    process.env.CODARIAFOOD_APK_ARQUIVO || "",
    path.join(raiz, "public", "downloads", "codariafood-garcom.apk"),
    path.join(raiz, "downloads", "codariafood-garcom.apk"),
    path.join(raiz, "app-garcom", "dist", "codariafood-garcom.apk"),
    path.join(raiz, "app-garcom", "dist", "codariafood-garcom-debug.apk"),
    ...anterioresApk(raiz),
  ].filter(Boolean);
}

function arquivoApk() {
  return candidatos().find((c) => existsSync(c) && statSync(c).isFile()) || "";
}

function metadadosApk(arquivo: string) {
  let versao = "";
  let versionCode = 0;
  const candidatosVersao = [
    arquivo ? path.join(path.dirname(arquivo), "codariafood-garcom.json") : "",
    path.join(process.cwd(), "public", "downloads", "codariafood-garcom.json"),
  ].filter(Boolean);
  for (const candidato of candidatosVersao) {
    try {
      const dados = JSON.parse(readFileSync(candidato, "utf8"));
      if (dados?.versao) versao = String(dados.versao);
      if (Number(dados?.version_code) > 0) versionCode = Number(dados.version_code);
      if (versao && versionCode) break;
    } catch { }
  }
  if (!versao || !versionCode) {
    try {
      const gradle = readFileSync(path.join(process.cwd(), "app-garcom", "android", "app", "build.gradle"), "utf8");
      if (!versao) versao = gradle.match(/versionName\s+"([^"]+)"/)?.[1] || "";
      if (!versionCode) versionCode = Number(gradle.match(/versionCode\s+(\d+)/)?.[1] || 0);
    } catch { }
  }
  let sha256 = "";
  let tamanhoBytes = 0;
  if (arquivo) {
    try {
      const dados = readFileSync(arquivo);
      tamanhoBytes = dados.length;
      sha256 = createHash("sha256").update(dados).digest("hex");
    } catch { }
  }
  return { versao, versionCode, sha256, tamanhoBytes };
}

export function OPTIONS(requisicao: NextRequest) {
  return respostaPreflightApp(requisicao);
}

export function GET(requisicao: NextRequest) {
  const arquivo = arquivoApk();
  const enderecoCaixa = enderecoCaixaRedeLocal(3100);
  const url = new URL(requisicao.url);
  if (url.searchParams.get("info") === "1") {
    const metadados = metadadosApk(arquivo);
    return comCorsApp(requisicao, NextResponse.json({
      disponivel: Boolean(arquivo),
      versao_apk: arquivo ? metadados.versao : "",
      version_code: arquivo ? metadados.versionCode : 0,
      sha256: arquivo ? metadados.sha256 : "",
      tamanho_bytes: arquivo ? metadados.tamanhoBytes : 0,
      endereco_caixa: enderecoCaixa,
      url_download: enderecoCaixa ? `${enderecoCaixa}/api/apk-garcom` : "/api/apk-garcom",
    }, { headers: { "Cache-Control": "no-store" } }));
  }
  if (!arquivo) {
    return NextResponse.json(
      { erro: "O arquivo do app do garçom ainda não foi incluído neste caixa. Gere o APK e coloque em public/downloads/codariafood-garcom.apk, ou informe um endereço externo nas configurações do dono." },
      { status: 404 }
    );
  }
  const dados = readFileSync(arquivo);
  return new NextResponse(dados, {
    headers: {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Disposition": "attachment; filename=\"codariafood-garcom.apk\"; filename*=UTF-8''codariafood-garcom.apk",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(dados.length),
      "Cache-Control": "no-store",
    },
  });
}
