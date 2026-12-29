import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { usuarioDaRequisicao } from "@/lib/db";
import { registrarLogRemoto } from "@/lib/logs-remotos";

export async function POST(req: NextRequest) {
  const usuario = usuarioDaRequisicao(req);
  if (usuario?.papel !== "dono") return NextResponse.json({ erro: "Só o dono pode encerrar o sistema" }, { status: 403 });
  const host = String(req.headers.get("host") || "").split(":")[0].toLowerCase();
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
    return NextResponse.json({ erro: "Encerrar só funciona no próprio computador do caixa" }, { status: 403 });
  }
  const dados = process.env.CODARIAFOOD_DATA_DIR || path.join(process.cwd(), "data");
  mkdirSync(dados, { recursive: true });
  const bandeira = path.join(dados, ".encerrar-solicitado");
  writeFileSync(bandeira, new Date().toISOString());
  registrarLogRemoto("info", "caixa", "sistema_encerrado_pelo_dono", "Dono encerrou o CodariaFood pelo botão Encerrar", {});
  setTimeout(() => {
    if (existsSync(bandeira)) process.exit(0);
  }, 2500).unref?.();
  return NextResponse.json({ ok: true });
}
