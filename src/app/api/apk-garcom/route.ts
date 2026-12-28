import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function candidatos() {
  const raiz = process.cwd();
  return [
    process.env.CODARIAFOOD_APK_ARQUIVO || "",
    path.join(raiz, "public", "downloads", "codariafood-garcom.apk"),
    path.join(raiz, "downloads", "codariafood-garcom.apk"),
    path.join(raiz, "app-garcom", "dist", "codariafood-garcom.apk"),
    path.join(raiz, "app-garcom", "dist", "codariafood-garcom-debug.apk"),
  ].filter(Boolean);
}

export function GET() {
  const arquivo = candidatos().find((c) => existsSync(c) && statSync(c).isFile());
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
      "Content-Disposition": 'attachment; filename="codariafood-garcom.apk"',
      "Content-Length": String(dados.length),
      "Cache-Control": "no-store",
    },
  });
}
