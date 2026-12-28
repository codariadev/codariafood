import { NextRequest, NextResponse } from "next/server";
import { estado, usuarioDaRequisicao } from "@/lib/db";
import { assinaturaAtual } from "@/lib/assinatura";

export async function GET(req: NextRequest) {
  const usuario = usuarioDaRequisicao(req);
  if (!usuario) return NextResponse.json({ erro: "Faça login" }, { status: 401 });
  return NextResponse.json({ ...estado(usuario), ...(usuario.papel === "dono" ? { assinatura: assinaturaAtual() } : {}) });
}
