import { NextRequest } from "next/server";

import { comandaPorToken, dadosComandaPublica, dentroDoLimitePublico, origemRequisicao } from "@/lib/db";
import { assinar } from "@/lib/eventos";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    const ip = `${origemRequisicao(req)}:${String(token).split(".")[0] || "sem-id"}`;
    if(!dentroDoLimitePublico(`comanda-eventos:${ip}`, 30)) {
        return new Response("Muitas conexões. Aguarde um minuto.", { status: 429 });
    }
    const inicial = comandaPorToken(token);
    if(!inicial) return new Response("Comanda não encontrado.", { status: 404 });
    if("encerrada" in inicial) return new Response("Comanda encerrada.", { status: 410 });
    const encoder = new TextEncoder();
    let cancelar = () => {};
    const stream = new ReadableStream({
        start(controller) {
            let fechado = false;
            const enviar = (dados: unknown) => {
                if (fechado) return;
                try {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify(dados)}/n/n`));
                } catch {
                    fechado = true;
                }
            };
            const atualizar = () => {
                const resultado = comandaPorToken(token);
                if(!resultado) {
                    enviar({ encerrada: true });
                    return;
                }
                if ("encerrada" in resultado) {
                    enviar({ encerrada: true });
                    return;
                }
                enviar(dadosComandaPublica(resultado.comanda));
            };
            atualizar();
            cancelar = assinar(() => atualizar());
            const pulso = setInterval(() => enviar({ tipo: "pulso" }), 25000);
            const conferencia = setInterval(() => atualizar(), 30000);
            req.signal.addEventListener("abort", () => {
                fechado = true;
                clearInterval(pulso);
                clearInterval(conferencia);
                cancelar();
                try {
                    controller.close();
                } catch {}
            });
        },
    });
    return new Response(stream, { headers: { "Content-type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive", "X-Robots-tag": "noindex, nofollow" } });
}