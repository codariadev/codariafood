import { notFound } from "next/navigation";
import Home from "../tela";
import { papeisDaRota, rotasTesteAtivas } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function PaginaRotaTeste({ params }: { params: Promise<{ rota: string }> }) {
  const { rota } = await params;
  if (!rotasTesteAtivas() || !papeisDaRota[rota]) notFound();
  return <Home rota={rota} />;
}
