import { NextRequest, NextResponse } from "next/server";
import { conferirPin, criarSessao, db, donoUsaPinPadrao, papeisDaRota, registrar, rotasTesteAtivas, Usuario } from "@/lib/db";

export async function GET() {
  return NextResponse.json({ mostrar_pins_padrao: donoUsaPinPadrao() });
}
export async function POST(req: NextRequest) {
  const corpo = await req.json().catch(() => ({}));
  const pin = corpo.pin;
  const rota = String(corpo.rota || "geral");
  if (rota !== "geral" && !rotasTesteAtivas()) return NextResponse.json({ erro: "Rotas de teste desligadas" }, { status: 404 });
  if (rota !== "geral" && !papeisDaRota[rota]) return NextResponse.json({ erro: "Rota desconhecida" }, { status: 404 });
  if (!/^\d{4,8}$/.test(String(pin || ""))) return NextResponse.json({ erro: "PIN inválido" }, { status: 400 });
  const candidatos = db.prepare("SELECT id,nome,papel,ativo,pin_hash FROM usuarios WHERE ativo=1").all() as (Usuario & { pin_hash: string })[];
  const usuario = candidatos.find((u) => conferirPin(String(pin), u.pin_hash));
  if (!usuario) return NextResponse.json({ erro: "PIN não reconhecido" }, { status: 401 });
  if (rota !== "geral" && !papeisDaRota[rota].includes(usuario.papel)) return NextResponse.json({ erro: `Este PIN não é da tela /${rota}` }, { status: 403 });
  registrar("login", usuario.id, `${usuario.nome} entrou${rota !== "geral" ? ` pela rota de teste /${rota}` : ""}`);
  const token = criarSessao(usuario);
  const res = NextResponse.json({ usuario: { id: usuario.id, nome: usuario.nome, papel: usuario.papel }, token: rota === "geral" ? undefined : token, rota });
  if (rota === "geral") res.cookies.set("codariafood_sessao", token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 12 * 60 * 60 });
  return res;
}
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("codariafood_sessao");
  return res;
}
