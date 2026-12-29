import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { iniciarLogsRemotos } = await import("@/lib/logs-remotos");
    iniciarLogsRemotos();
    const pidSupervisor = Number(process.env.CODARIAFOOD_SUPERVISOR_PID || 0);
    if (pidSupervisor > 0) {
      setInterval(() => {
        try { process.kill(pidSupervisor, 0); } catch { process.exit(0); }
      }, 2000).unref?.();
    }
  } catch { }
}

export const onRequestError: Instrumentation.onRequestError = async (erro, requisicao) => {
  try {
    if (process.env.NEXT_RUNTIME !== "nodejs") return;
    const { registrarLogRemoto } = await import("@/lib/logs-remotos");
    const mensagem = erro instanceof Error ? erro.message : String(erro || "Erro desconhecido");
    const digest = typeof erro === "object" && erro !== null && "digest" in erro ? String((erro as { digest?: unknown }).digest || "") : "";
    const pathname = String(requisicao?.path || "").split("?")[0].slice(0, 200);
    registrarLogRemoto("erro", "caixa", "erro_rota", mensagem, {
      pathname,
      metodo: String(requisicao?.method || "").slice(0, 10),
      ...(digest ? { digest: digest.slice(0, 100) } : {}),
    });
  } catch { }
};
