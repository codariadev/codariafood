import { NextRequest, NextResponse } from "next/server";
import { estado, usuarioDaRequisicao } from "@/lib/db";
import { assinaturaAtual } from "@/lib/assinatura";
import { statusLogsRemotos } from "@/lib/logs-remotos";
import { versaoAtual } from "@/lib/sincronia";

export async function GET(req: NextRequest) {
  const usuario = usuarioDaRequisicao(req);
  if (!usuario) return NextResponse.json({ erro: "Faça login" }, { status: 401 });
  return NextResponse.json({ ...estado(usuario), versao_sistema: versaoAtual, ...(usuario.papel === "dono" ? { assinatura: assinaturaAtual(), logs_remotos: statusLogsRemotos() } : {}) });
}
