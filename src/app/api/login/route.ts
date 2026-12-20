import { NextRequest, NextResponse } from "next/server";
import { conferirPin, criarSessao, db, registrar, Usuario } from "@/lib/db";

export async function POST(req: NextRequest) {
  const { pin } = await req.json().catch(() => ({ pin: "" }));
  if (!/^\d{4,8}$/.test(String(pin || ""))) return NextResponse.json({ erro: "PIN inválido" }, { status: 400 });
  const candidatos = db.prepare("SELECT id,nome,papel,ativo,pin_hash FROM usuarios WHERE ativo=1").all() as (Usuario & { pin_hash: string })[];
  const usuario = candidatos.find((u) => conferirPin(String(pin), u.pin_hash));
  if (!usuario) return NextResponse.json({ erro: "PIN não reconhecido" }, { status: 401 });
  registrar("login", usuario.id, `${usuario.nome} entrou`);
  const res = NextResponse.json({ usuario: { id: usuario.id, nome: usuario.nome, papel: usuario.papel } });
  res.cookies.set("codariafood_sessao", criarSessao(usuario), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 12 * 60 * 60 });
  return res;
}
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("codariafood_sessao");
  return res;
}
