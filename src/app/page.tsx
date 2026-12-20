import Home from "./tela";
import { rotasTesteAtivas } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function PaginaInicial() {
  if (!rotasTesteAtivas()) return <Home />;
  return <>
    <nav style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", padding: "18px 18px 0", background: "#0b1220" }}>
      {[["/dono", "Dono · PIN 1000"], ["/pdv", "PDV · PIN 2000"], ["/cozinha", "Cozinha · PIN 3000"], ["/garcom", "Garçom · PIN 4001/4002"]].map(([href, nome]) => <a key={href} href={href} target="_blank" rel="noreferrer" style={{ color: "#c4b5fd", border: "1px solid rgba(167,139,250,.55)", borderRadius: 999, padding: "10px 16px", fontWeight: 800, textDecoration: "none" }}>{nome}</a>)}
    </nav>
    <Home />
  </>;
}
