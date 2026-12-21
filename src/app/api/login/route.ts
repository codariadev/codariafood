import { NextRequest, NextResponse } from "next/server";
import { normalizarLogin } from "@/lib/telefone";
import { conferirPin, conferirSenha, configValor, criarSessao, criarSessaoCozinhaDerivada, criarSessaoPainelGarcom, db, dentroDoLimitePublico, donoUsaPinPadrao, papeisDaRota, registrar, revogarSessao, rotasTesteAtivas, usuarioDaRequisicao, Usuario } from "@/lib/db";

export async function GET() {
  return NextResponse.json({ mostrar_pins_padrao: donoUsaPinPadrao(), acesso_garcom: configValor("acesso_garcom", "texto_senha") });
}
export async function POST(req: NextRequest) {
  const corpo = await req.json().catch(() => ({}));
  const rota = String(corpo.rota || "geral");
  if (rota !== "geral" && !rotasTesteAtivas()) return NextResponse.json({ erro: "Rotas de teste desligadas" }, { status: 404 });
  if (rota !== "geral" && !papeisDaRota[rota]) return NextResponse.json({ erro: "Rota desconhecida" }, { status: 404 });
  const origem = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!dentroDoLimitePublico(`login:${origem}`, 30, 60000)) return NextResponse.json({ erro: "Muitas tentativas. Espere um minuto e tente de novo." }, { status: 429 });
  if (corpo.abrir_cozinha) {
    const origem = usuarioDaRequisicao(req);
    if (!origem || !["dono", "recepcionista"].includes(origem.papel)) return NextResponse.json({ erro: "Só quem está no caixa pode abrir a cozinha no monitor" }, { status: 403 });
    const tokenCozinha = criarSessaoCozinhaDerivada(origem);
    if (!tokenCozinha) return NextResponse.json({ erro: "Não há usuário de cozinha ativo. Cadastre em Equipe." }, { status: 400 });
    registrar("cozinha_monitor_aberta", origem.id, `${origem.nome} abriu a cozinha no monitor do caixa`);
    return NextResponse.json({ token: tokenCozinha, caminho: "/cozinha" });
  }
  if (corpo.ponto_fixo) {
    if (configValor("acesso_garcom", "texto_senha") !== "pin_fixo") return NextResponse.json({ erro: "O painel sem login só abre quando o dono escolhe PIN em ponto fixo" }, { status: 403 });
    if (rota !== "geral" && rota !== "garcom") return NextResponse.json({ erro: `O painel do garçom não é da tela /${rota}` }, { status: 403 });
    registrar("painel_garcom_aberto", null, "Painel do garçom em ponto fixo aberto sem garçom logado");
    const tokenPainel = criarSessaoPainelGarcom();
    const resPainel = NextResponse.json({ usuario: { id: 0, nome: "Ponto fixo", papel: "garcom", metodo: "ponto_fixo" }, token: rota === "geral" ? undefined : tokenPainel, rota });
    if (rota === "geral") resPainel.cookies.set("codariafood_sessao", tokenPainel, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 12 * 60 * 60 });
    return resPainel;
  }
  type Linha = Usuario & { pin_hash: string; login: string | null; senha_hash: string | null };
  let usuario: Linha | undefined;
  const login = normalizarLogin(String(corpo.usuario || ""));
  const senha = String(corpo.senha || "");
  if (login || senha) {
    if (!login || !senha) return NextResponse.json({ erro: "Informe usuário e senha" }, { status: 400 });
    const candidato = db.prepare("SELECT id,nome,papel,ativo,pin_hash,login,senha_hash FROM usuarios WHERE ativo=1 AND lower(login)=?").get(login) as Linha | undefined;
    if (!candidato || !conferirSenha(senha, candidato.senha_hash)) return NextResponse.json({ erro: "Usuário ou senha não conferem" }, { status: 401 });
    usuario = candidato;
  } else {
    const pin = corpo.pin;
    if (!/^\d{4,8}$/.test(String(pin || ""))) return NextResponse.json({ erro: "PIN inválido" }, { status: 400 });
    const candidatos = db.prepare("SELECT id,nome,papel,ativo,pin_hash,login,senha_hash FROM usuarios WHERE ativo=1").all() as Linha[];
    usuario = candidatos.find((u) => conferirPin(String(pin), u.pin_hash));
    if (!usuario) return NextResponse.json({ erro: "PIN não reconhecido" }, { status: 401 });
    if (usuario.papel === "garcom" && configValor("acesso_garcom", "texto_senha") === "pin_fixo") return NextResponse.json({ erro: "No ponto fixo, abra o painel do garçom e informe seu PIN ao confirmar ou entregar" }, { status: 403 });
    const exigeSenha = usuario.senha_hash && (["dono", "recepcionista", "garcom"].includes(usuario.papel));
    if (exigeSenha) return NextResponse.json({ erro: "Esta pessoa já tem usuário e senha. Entre com usuário e senha." }, { status: 403 });
  }
  if (rota !== "geral" && !papeisDaRota[rota].includes(usuario.papel)) return NextResponse.json({ erro: `Este login não é da tela /${rota}` }, { status: 403 });
  registrar("login", usuario.id, `${usuario.nome} entrou${rota !== "geral" ? ` pela rota de teste /${rota}` : ""}`);
  const token = criarSessao(usuario, login || senha ? "senha" : "pin");
  const res = NextResponse.json({ usuario: { id: usuario.id, nome: usuario.nome, papel: usuario.papel }, token: rota === "geral" ? undefined : token, rota });
  if (rota === "geral") res.cookies.set("codariafood_sessao", token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 12 * 60 * 60 });
  return res;
}
export async function DELETE(req: NextRequest) {
  const autorizacao = req.headers.get("authorization") || "";
  if (autorizacao.startsWith("Bearer ")) revogarSessao(autorizacao.slice(7));
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("codariafood_sessao");
  return res;
}
