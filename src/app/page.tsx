import Home from "./tela";
import { rotasTesteAtivas } from "@/lib/db";

export const dynamic = "force-dynamic";

export default function PaginaInicial() {
  if (!rotasTesteAtivas()) return <Home />;
  return <>
    <nav className="rotas-teste" style={{ display: "flex", gap: 8, flexWrap: "nowrap", overflowX: "auto", justifyContent: "center", padding: "8px 12px", background: "#f8fafc" }}>
      {[["/dono", "Dono · PIN 1000"], ["/pdv", "PDV · PIN 2000"], ["/cozinha", "Cozinha · PIN 3000"], ["/garcom", "Garçom · PIN 4001/4002"]].map(([href, nome]) => <a key={href} href={href} target="_blank" rel="noreferrer" style={{ color: "#5b21b6", background: "#ffffff", border: "1px solid rgba(124,58,237,.45)", borderRadius: 999, padding: "7px 13px", fontWeight: 800, fontSize: 13, whiteSpace: "nowrap", textDecoration: "none" }}>{nome}</a>)}
    </nav>
    <Home />
  </>;
}
