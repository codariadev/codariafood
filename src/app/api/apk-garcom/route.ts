import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { enderecoCaixaRedeLocal } from "@/lib/rede-local";

export const dynamic = "force-dynamic";

function candidatos() {
  const raiz = process.cwd();
  return [
    process.env.CODARIAFOOD_APK_ARQUIVO || "",
    path.join(raiz, "public", "downloads", "codariafood-garcom.apk"),
    path.join(raiz, "downloads", "codariafood-garcom.apk"),
    path.join(raiz, "app-garcom", "dist", "codariafood-garcom.apk"),
    path.join(raiz, "app-garcom", "dist", "codariafood-garcom-debug.apk"),
    path.join(raiz, ".atualizacao", "anterior", "public", "downloads", "codariafood-garcom.apk"),
  ].filter(Boolean);
}

function arquivoApk() {
  return candidatos().find((c) => existsSync(c) && statSync(c).isFile()) || "";
}

function versaoApk(arquivo: string) {
  const candidatosVersao = [
    arquivo ? path.join(path.dirname(arquivo), "codariafood-garcom.json") : "",
    path.join(process.cwd(), "public", "downloads", "codariafood-garcom.json"),
  ].filter(Boolean);
  for (const candidato of candidatosVersao) {
    try {
      const dados = JSON.parse(readFileSync(candidato, "utf8"));
      if (dados?.versao) return String(dados.versao);
    } catch { }
  }
  try {
    const gradle = readFileSync(path.join(process.cwd(), "app-garcom", "android", "app", "build.gradle"), "utf8");
    const achado = gradle.match(/versionName\s+"([^"]+)"/);
    if (achado) return achado[1];
  } catch { }
  return "";
}

export function GET(requisicao: Request) {
  const arquivo = arquivoApk();
  const enderecoCaixa = enderecoCaixaRedeLocal(3100);
  const url = new URL(requisicao.url);
  if (url.searchParams.get("info") === "1") {
    return NextResponse.json({
      disponivel: Boolean(arquivo),
      versao_apk: arquivo ? versaoApk(arquivo) : "",
      endereco_caixa: enderecoCaixa,
      url_download: enderecoCaixa ? `${enderecoCaixa}/api/apk-garcom` : "/api/apk-garcom",
    }, { headers: { "Cache-Control": "no-store" } });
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
