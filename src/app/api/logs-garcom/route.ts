import { NextRequest, NextResponse } from "next/server";
import { dentroDoLimitePublico } from "@/lib/db";
import { registrarLogRemoto } from "@/lib/logs-remotos";
import { comCorsApp, respostaPreflightApp } from "@/lib/cors-app";

const LIMITE_BYTES = 64 * 1024;
const LIMITE_EVENTOS = 50;

export async function OPTIONS(req: NextRequest) {
  return respostaPreflightApp(req);
}
export async function POST(req: NextRequest) {
  const origem = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!dentroDoLimitePublico(`logs-garcom:${origem}`, 30, 60000)) {
    return comCorsApp(req, NextResponse.json({ erro: "Muitos envios de diagnóstico. Espere um minuto e tente de novo." }, { status: 429 }));
  }
  const declarado = Number(req.headers.get("content-length") || 0);
  if (declarado > LIMITE_BYTES) return comCorsApp(req, NextResponse.json({ erro: "Diagnóstico grande demais" }, { status: 413 }));
  let texto = "";
  try {
    texto = await req.text();
  } catch {
    return comCorsApp(req, NextResponse.json({ erro: "Não consegui ler o diagnóstico" }, { status: 400 }));
  }
  if (new TextEncoder().encode(texto).length > LIMITE_BYTES) {
    return comCorsApp(req, NextResponse.json({ erro: "Diagnóstico grande demais" }, { status: 413 }));
  }
  let corpo: any = {};
  try { corpo = JSON.parse(texto || "{}"); } catch { return comCorsApp(req, NextResponse.json({ erro: "Diagnóstico inválido" }, { status: 400 })); }
  const eventos = Array.isArray(corpo?.eventos) ? corpo.eventos : null;
  if (!eventos) return comCorsApp(req, NextResponse.json({ erro: "Informe a lista de eventos" }, { status: 400 }));
  if (eventos.length > LIMITE_EVENTOS) return comCorsApp(req, NextResponse.json({ erro: "Eventos demais de uma vez" }, { status: 413 }));
  const aceitos: string[] = [];
  for (const evento of eventos) {
    if (!evento || typeof evento !== "object") continue;
    const nivel = evento.nivel === "erro" || evento.nivel === "aviso" ? evento.nivel : "info";
    const id = registrarLogRemoto(
      nivel,
      "garcom",
      String(evento.tipo || "diagnostico_garcom").slice(0, 60),
      String(evento.mensagem || "Diagnóstico do app do garçom").slice(0, 500),
      evento.contexto && typeof evento.contexto === "object" && !Array.isArray(evento.contexto) ? evento.contexto : {},
      { id: typeof evento.id === "string" ? evento.id : undefined, criadoEm: typeof evento.criado_em === "string" ? evento.criado_em : undefined, semDedupe: true },
    );
    if (id) aceitos.push(id);
  }
  return comCorsApp(req, NextResponse.json({ aceitos }));
}
