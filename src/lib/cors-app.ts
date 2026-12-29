import { NextRequest, NextResponse } from "next/server";

const ORIGENS_APP = new Set(["http://localhost", "https://localhost", "capacitor://localhost"]);

export function cabecalhosCorsApp(req: NextRequest): Record<string, string> {
  const origem = req.headers.get("origin") || "";
  if (!ORIGENS_APP.has(origem)) return {};
  return {
    "Access-Control-Allow-Origin": origem,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function respostaPreflightApp(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: cabecalhosCorsApp(req) });
}

export function comCorsApp(req: NextRequest, resposta: NextResponse) {
  for (const [nome, valor] of Object.entries(cabecalhosCorsApp(req))) resposta.headers.set(nome, valor);
  return resposta;
}
