import { NextRequest, NextResponse } from "next/server";
import { estado, renovarSessaoSePreciso, tokenDaRequisicao, usuarioDaRequisicao } from "@/lib/db";
import { assinaturaAtual } from "@/lib/assinatura";
import { statusLogsRemotos } from "@/lib/logs-remotos";
import { versaoAtual } from "@/lib/sincronia";

export async function GET(req: NextRequest) {
  const usuario = usuarioDaRequisicao(req);
  if (!usuario) return NextResponse.json({ erro: "Faça login" }, { status: 401 });
  const renovado = renovarSessaoSePreciso(tokenDaRequisicao(req));
  const res = NextResponse.json({ ...estado(usuario), versao_sistema: versaoAtual, ...(usuario.papel === "dono" ? { assinatura: assinaturaAtual(), logs_remotos: statusLogsRemotos() } : {}), ...(renovado ? { sessao_token: renovado } : {}) });
  if (renovado && req.cookies.get("codariafood_sessao")?.value) res.cookies.set("codariafood_sessao", renovado, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
  return res;
}
