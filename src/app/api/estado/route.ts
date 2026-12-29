import { NextRequest, NextResponse } from "next/server";
import { DURACAO_SESSAO_MS, estado, renovarSessaoSePreciso, usuarioDaRequisicao } from "@/lib/db";
import { assinaturaAtual } from "@/lib/assinatura";
import { statusLogsRemotos } from "@/lib/logs-remotos";
import { versaoAtual } from "@/lib/sincronia";

export async function GET(req: NextRequest) {
  const usuario = usuarioDaRequisicao(req);
  if (!usuario) return NextResponse.json({ erro: "Faça login" }, { status: 401 });
  const res = NextResponse.json({ ...estado(usuario), versao_sistema: versaoAtual, ...(usuario.papel === "dono" ? { assinatura: assinaturaAtual(), logs_remotos: statusLogsRemotos() } : {}) });
  const renovado = renovarSessaoSePreciso(req.cookies.get("codariafood_sessao")?.value);
  if (renovado) res.cookies.set("codariafood_sessao", renovado, { httpOnly: true, sameSite: "lax", path: "/", maxAge: DURACAO_SESSAO_MS / 1000 });
  return res;
}
