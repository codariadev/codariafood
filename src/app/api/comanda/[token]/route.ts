import { NextRequest, NextResponse } from "next/server";
import { comandaPorToken, dadosComandaPublica, dentroDoLimitePublico, origemRequisicao } from "@/lib/db";

export const dynamic = "force-dynamic";

const cabecalhos = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = `${origemRequisicao(req)}:${String(token).split(".")[0] || "sem-id"}`;
  if (!dentroDoLimitePublico(`comanda:${ip}`, 120)) {
    return NextResponse.json({ erro: "Muitas consultas. Aguarde um minuto." }, { status: 429, headers: cabecalhos });
  }
  const resultado = comandaPorToken(token);
  if (!resultado) {
    if (!dentroDoLimitePublico(`comanda-invalida:${ip}`, 30)) {
      return NextResponse.json({ erro: "Muitas tentativas. Aguarde um minuto." }, { status: 429, headers: cabecalhos });
    }
    return NextResponse.json({ erro: "Comanda não encontrada. Peça um novo QR ao garçom." }, { status: 404, headers: cabecalhos });
  }
  if ("encerrada" in resultado) {
    return NextResponse.json({ encerrada: true, erro: "Comanda encerrada." }, { status: 410, headers: cabecalhos });
  }
  return NextResponse.json(dadosComandaPublica(resultado.comanda), { headers: cabecalhos });
}
