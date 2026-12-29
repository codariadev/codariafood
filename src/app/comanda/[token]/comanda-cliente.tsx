"use client";
import { useEffect, useState } from "react";
import { nomeComanda } from "@/lib/rotulos";

const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const estados: Record<string, string> = {
  feito: "Aguardando preparo",
  preparo: "Em preparo",
  finalizado: "Pronto",
  entregue: "Entregue",
};
const lista = (texto: string) => (texto || "").split(",").map((x) => x.trim()).filter(Boolean);
const hora = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—";

export default function ComandaCliente({ token }: { token: string }) {
  const [dados, setDados] = useState<any>(null);
  const [encerrada, setEncerrada] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      try {
        const r = await fetch(`/api/comanda/${encodeURIComponent(token)}`, { cache: "no-store" });
        const corpo = await r.json().catch(() => ({}));
        if (!ativo) return;
        if (r.status === 410 || corpo.encerrada) {
          setEncerrada(true);
          setDados(null);
          return;
        }
        if (!r.ok) {
          setErro(corpo.erro || "Não foi possível abrir a comanda.");
          return;
        }
        setErro("");
        setDados(corpo);
      } catch {
        if (ativo) setErro("Sem conexão com o estabelecimento. Se continuar, peça a comanda no papel ao garçom.");
      }
    }
    carregar();
    const fonte = new EventSource(`/api/comanda/${encodeURIComponent(token)}/eventos`);
    fonte.onmessage = (evento) => {
      try {
        const corpo = JSON.parse(evento.data);
        if (corpo.tipo === "pulso") return;
        if (corpo.encerrada) {
          setEncerrada(true);
          setDados(null);
          fonte.close();
          return;
        }
        setErro("");
        setDados(corpo);
      } catch {}
    };
    fonte.onerror = () => {};
    const reserva = setInterval(carregar, 15000);
    return () => {
      ativo = false;
      fonte.close();
      clearInterval(reserva);
    };
  }, [token]);

  if (encerrada) return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20 }}>
      <section className="cartao" style={{ width: "100%", maxWidth: 480, textAlign: "center" }}>
        <p style={{ color: "#a78bfa", fontWeight: 800, margin: 0, letterSpacing: 1 }}>{dados?.estabelecimento || "CodariaFood"}</p>
        <h1 style={{ fontSize: 34 }}>Comanda encerrada</h1>
        <p style={{ color: "#9ca3af", lineHeight: 1.6 }}>O link desta comanda expirou após o checkout. Obrigado pela visita.</p>
      </section>
    </main>
  );

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 18 }}>
      <header>
        <p style={{ color: "#7c3aed", fontWeight: 800, margin: 0, letterSpacing: 1 }}>{dados?.estabelecimento || "CodariaFood"}</p>
        <h1 style={{ fontSize: 36, margin: "8px 0", color: "#0f172a" }}>Sua comanda{dados ? ` · ${nomeComanda(dados.mesa_numero, dados.tipo, dados.cliente_nome)}` : ""}</h1>
        <p style={{ color: "#64748b", margin: 0 }}>{dados ? `${dados.tipo === "mesa" ? `${dados.area} · ` : ""}aberta às ${hora(dados.aberta_em)} · atualiza sozinha` : "Carregando sua comanda..."}</p>
      </header>
      {erro && <p className="cartao alerta-erro" role="alert" style={{ marginTop: 18, padding: "13px 16px", fontWeight: 700, lineHeight: 1.5 }}>{erro}</p>}
      {dados && <>
        {dados.checkout_em && <p className="cartao alerta-aviso" style={{ fontWeight: 800, marginTop: 18, padding: "13px 16px", lineHeight: 1.5 }}>Checkout feito às {hora(dados.checkout_em)}. Este link fica disponível por mais alguns minutos.</p>}
        <section className="cartao" style={{ marginTop: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <h2 style={{ margin: 0 }}>Total até agora</h2>
            <strong style={{ fontSize: 34, color: "#a78bfa" }}>{reais(dados.total_centavos)}</strong>
          </div>
          {dados.pedidos.length === 0 && <p style={{ color: "#9ca3af" }}>Nenhum pedido lançado ainda.</p>}
        </section>
        <div style={{ display: "grid", gap: 14, marginTop: 14 }}>
          {dados.pedidos.map((pedido: any) => <article key={pedido.id} className="cartao">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <strong style={{ fontSize: 20 }}>Pedido {pedido.id} · {hora(pedido.feito_em)}</strong>
              <span className="selo" style={{ color: "#c4b5fd", background: "#2e1065" }}>{estados[pedido.estado] || pedido.estado}</span>
            </div>
            <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
              {pedido.itens.map((item: any, indice: number) => <div key={indice} style={{ background: "#1e293b", borderRadius: 14, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 19 }}>{item.quantidade}× {item.nome}</strong>
                  <strong style={{ color: "#a78bfa" }}>{reais(item.preco_centavos * item.quantidade)}</strong>
                </div>
                {lista(item.retiradas).map((r: string) => <div key={r} style={{ color: "#fca5a5", fontWeight: 800, marginTop: 6 }}>SEM {r.toUpperCase()}</div>)}
                {lista(item.opcionais).map((o: string) => <div key={o} style={{ color: "#6ee7b7", fontWeight: 700, marginTop: 6 }}>+ {o}</div>)}
                {item.observacao && <div style={{ color: "#fcd34d", marginTop: 6 }}>{item.observacao}</div>}
              </div>)}
            </div>
            <p style={{ color: "#9ca3af", margin: "12px 0 0" }}>Total do pedido: <strong style={{ color: "#f3f4f6" }}>{reais(pedido.total_centavos)}</strong></p>
          </article>)}
        </div>
        <p style={{ color: "#64748b", fontSize: 14, lineHeight: 1.6 }}>Esta página é só para acompanhar. Para pedir, alterar ou fechar a conta, chame o garçom ou vá ao caixa, conforme a casa.</p>
      </>}
    </main>
  );
}
