import { NextRequest, NextResponse } from "next/server";
import { estado, usuarioDaSessao } from "@/lib/db";

export async function GET(req: NextRequest) {
  const usuario = usuarioDaSessao(req.cookies.get("codariafood_sessao")?.value);
  if (!usuario) return NextResponse.json({ erro: "Faça login" }, { status: 401 });
  return NextResponse.json(estado(usuario));
}
