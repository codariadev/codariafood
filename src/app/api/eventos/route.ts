import { NextRequest } from "next/server";
import { usuarioDaSessao } from "@/lib/db";
import { assinar } from "@/lib/eventos";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const usuario = usuarioDaSessao(req.cookies.get("codariafood_sessao")?.value);
  if (!usuario) return new Response("Faça login", { status: 401 });
  const encoder = new TextEncoder();
  let cancelar = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const enviar = (mensagem: string) => controller.enqueue(encoder.encode(`data: ${mensagem}\n\n`));
      enviar(JSON.stringify({ tipo: "conectado", detalhe: usuario.nome }));
      cancelar = assinar(enviar);
      const pulso = setInterval(() => enviar(JSON.stringify({ tipo: "pulso" })), 25000);
      req.signal.addEventListener("abort", () => { clearInterval(pulso); cancelar(); controller.close(); });
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" } });
}
