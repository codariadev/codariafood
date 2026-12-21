import ComandaCliente from "./comanda-cliente";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sua comanda · CodariaFood", robots: { index: false, follow: false } };

export default async function PaginaComanda({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ComandaCliente token={token} />;
}
