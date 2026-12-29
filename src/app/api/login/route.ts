import { NextRequest, NextResponse } from "next/server";
import { normalizarLogin } from "@/lib/telefone";
import { conferirPin, conferirSenha, configValor, criarSessao, criarSessaoCozinhaDerivada, criarSessaoPainelGarcom, db, dentroDoLimitePublico, donoUsaPinPadrao, origemRequisicao, modoDemo, papeisDaRota, registrar, revogarSessao, rotasTesteAtivas, usuarioDaRequisicao, Usuario } from "@/lib/db";
import { trocarSenhaDonoNoCrm, validarLoginDonoNoCrm, vincularDonoDoCrm } from "@/lib/login-dono";
import { buildAtual, versaoAtual } from "@/lib/sincronia";
import { comCorsApp, respostaPreflightApp } from "@/lib/cors-app";

export async function OPTIONS(req: NextRequest) {
  return respostaPreflightApp(req);
}
export async function GET(req: NextRequest) {
  return comCorsApp(req, NextResponse.json({ sistema: "codariafood", versao: versaoAtual, versao_sistema: versaoAtual, build_id: buildAtual, mostrar_pins_padrao: donoUsaPinPadrao(), acesso_garcom: configValor("acesso_garcom", "texto_senha"), modo_demo: modoDemo(), nome_estabelecimento: configValor("nome_estabelecimento", "CodariaFood") }));
}
export async function POST(req: NextRequest) {
  const corpo = await req.json().catch(() => ({}));
  const rota = String(corpo.rota || "geral");
  if (rota !== "geral" && !rotasTesteAtivas()) return NextResponse.json({ erro: "Rotas de teste desligadas" }, { status: 404 });
  if (rota !== "geral" && !papeisDaRota[rota]) return NextResponse.json({ erro: "Rota desconhecida" }, { status: 404 });
  const identificador = normalizarLogin(String(corpo.usuario || corpo.trocar_senha_dono?.email || "")) || "pin";
  if (!dentroDoLimitePublico(`login:${origemRequisicao(req)}:${identificador}`, 30, 60000)) return NextResponse.json({ erro: "Muitas tentativas. Espere um minuto e tente de novo." }, { status: 429 });
  if (corpo.abrir_cozinha) {
    const origem = usuarioDaRequisicao(req);
    if (!origem || !["dono", "recepcionista"].includes(origem.papel)) return NextResponse.json({ erro: "Só quem está no caixa pode abrir a cozinha no monitor" }, { status: 403 });
    const tokenCozinha = criarSessaoCozinhaDerivada(origem);
    if (!tokenCozinha) return NextResponse.json({ erro: "Não há usuário de cozinha ativo. Cadastre em Equipe." }, { status: 400 });
    registrar("cozinha_monitor_aberta", origem.id, `${origem.nome} abriu a cozinha no monitor do caixa`);
    return NextResponse.json({ token: tokenCozinha, caminho: "/cozinha" });
  }
  type Linha = Usuario & { pin_hash: string; login: string | null; senha_hash: string | null; ponto_fixo?: number; origem_crm?: number };
  let usuario: Linha | undefined;
  const login = normalizarLogin(String(corpo.usuario || ""));
  const senha = String(corpo.senha || "");
  if (corpo.trocar_senha_dono) {
    const troca = corpo.trocar_senha_dono;
    const email = normalizarLogin(String(troca.email || ""));
    const senhaAtual = String(troca.senha_atual || "");
    const novaSenha = String(troca.nova_senha || "");
    if (!email || !senhaAtual) return NextResponse.json({ erro: "Informe o e-mail e a senha inicial" }, { status: 400 });
    if (novaSenha.length < 6) return NextResponse.json({ erro: "A nova senha precisa ter pelo menos 6 caracteres" }, { status: 400 });
    const resultado = await trocarSenhaDonoNoCrm(email, senhaAtual, novaSenha);
    if (resultado.tipo === "indisponivel") return NextResponse.json({ erro: `Não consegui falar com o CRM para trocar a senha: ${resultado.motivo}. Confira a internet deste caixa e tente de novo.` }, { status: 503 });
    if (resultado.tipo === "recusado") return NextResponse.json({ erro: resultado.erro }, { status: resultado.status });
    usuario = vincularDonoDoCrm(resultado.dono, novaSenha) as Linha;
  } else if (login || senha) {
    if (!login || !senha) return NextResponse.json({ erro: "Informe usuário e senha" }, { status: 400 });
    const candidato = db.prepare("SELECT id,nome,papel,ativo,pin_hash,login,senha_hash,ponto_fixo,origem_crm FROM usuarios WHERE ativo=1 AND lower(login)=?").get(login) as Linha | undefined;
    const senhaLocalConfere = Boolean(candidato && conferirSenha(senha, candidato.senha_hash));
    const donoDoCrm = Boolean(candidato && candidato.papel === "dono" && candidato.origem_crm === 1);
    if (login.includes("@") && !modoDemo() && (!candidato || donoDoCrm || !senhaLocalConfere)) {
      const resultado = await validarLoginDonoNoCrm(login, senha);
      if (resultado.tipo === "indisponivel") {
        if (donoDoCrm && senhaLocalConfere && candidato) {
          usuario = candidato;
        } else {
          return NextResponse.json({ erro: candidato ? `Senha não confere neste caixa e não consegui confirmar no CRM: ${resultado.motivo}. Se gerou uma senha inicial nova, conecte o caixa à internet e tente de novo.` : `Primeiro acesso do dono precisa confirmar no CRM, mas ${resultado.motivo}. Conecte o caixa à internet e tente de novo.` }, { status: 503 });
        }
      } else if (resultado.tipo === "recusado") {
        return NextResponse.json({ erro: resultado.erro }, { status: resultado.status });
      } else if (resultado.dono.precisaTrocarSenha) {
        return NextResponse.json({ precisa_trocar_senha: true, email: resultado.dono.email, nome: resultado.dono.nome });
      } else {
        usuario = vincularDonoDoCrm(resultado.dono, senha) as Linha;
      }
    } else if (candidato && senhaLocalConfere) {
      usuario = candidato;
    } else {
      return NextResponse.json({ erro: "Usuário ou senha não conferem" }, { status: 401 });
    }
  } else {
    const pin = corpo.pin;
    if (!/^\d{4,8}$/.test(String(pin || ""))) return NextResponse.json({ erro: "PIN inválido" }, { status: 400 });
    const candidatos = db.prepare("SELECT id,nome,papel,ativo,pin_hash,login,senha_hash,ponto_fixo FROM usuarios WHERE ativo=1").all() as Linha[];
    usuario = candidatos.find((u) => conferirPin(String(pin), u.pin_hash));
    if (!usuario) return NextResponse.json({ erro: "PIN não reconhecido" }, { status: 401 });
    const exigeSenha = usuario.senha_hash && (["dono", "recepcionista", "garcom"].includes(usuario.papel));
    if (exigeSenha) return NextResponse.json({ erro: "Esta pessoa já tem usuário e senha. Entre com usuário e senha." }, { status: 403 });
  }
  if (rota !== "geral" && !papeisDaRota[rota].includes(usuario.papel)) return NextResponse.json({ erro: `Este login não é da tela /${rota}` }, { status: 403 });
  if (usuario.papel === "garcom" && usuario.ponto_fixo === 1 && configValor("acesso_garcom", "texto_senha") === "pin_fixo") {
    registrar("painel_garcom_aberto", usuario.id, `Ponto fixo aberto com o login de ${usuario.nome}; cada garçom se identifica ao confirmar`);
    const tokenPainel = criarSessaoPainelGarcom();
    const resPainel = NextResponse.json({ usuario: { id: 0, nome: "Ponto fixo", papel: "garcom", metodo: "ponto_fixo" }, token: tokenPainel, rota });
    if (rota === "geral") resPainel.cookies.set("codariafood_sessao", tokenPainel, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
    return resPainel;
  }
  registrar("login", usuario.id, `${usuario.nome} entrou${rota !== "geral" ? ` pela rota de teste /${rota}` : ""}`);
  const token = criarSessao(usuario, login || senha || corpo.trocar_senha_dono ? "senha" : "pin");
  const res = NextResponse.json({ usuario: { id: usuario.id, nome: usuario.nome, papel: usuario.papel }, token, rota });
  if (rota === "geral") res.cookies.set("codariafood_sessao", token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 24 * 60 * 60 });
  return res;
}
export async function DELETE(req: NextRequest) {
  const autorizacao = req.headers.get("authorization") || "";
  if (autorizacao.startsWith("Bearer ")) revogarSessao(autorizacao.slice(7));
  revogarSessao(req.cookies.get("codariafood_sessao")?.value);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("codariafood_sessao");
  return res;
}
