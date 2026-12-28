import { NextRequest, NextResponse } from "next/server";
import { normalizarLogin } from "@/lib/telefone";
import { conferirPin, conferirSenha, configValor, criarSessao, criarSessaoCozinhaDerivada, criarSessaoPainelGarcom, db, dentroDoLimitePublico, donoUsaPinPadrao, modoDemo, papeisDaRota, registrar, revogarSessao, rotasTesteAtivas, usuarioDaRequisicao, Usuario } from "@/lib/db";
import { bloqueioLocalRestanteMinutos, donoLocalPorLogin, limparFalhasLocais, registrarFalhaLocal, trocarSenhaDonoNoCrm, validarLoginDonoNoCrm, vincularDonoDoCrm } from "@/lib/login-dono";

export async function GET() {
  return NextResponse.json({ modo_demo: modoDemo(), mostrar_pins_padrao: modoDemo() && donoUsaPinPadrao(), acesso_garcom: configValor("acesso_garcom", "texto_senha") });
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
    if (!modoDemo()) return NextResponse.json({ erro: "Painel sem login é só do modo demo. Entre com usuário e senha." }, { status: 403 });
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
  const responderSessao = (quem: Usuario) => {
    if (rota !== "geral" && !papeisDaRota[rota].includes(quem.papel)) return NextResponse.json({ erro: `Este login não é da tela /${rota}` }, { status: 403 });
    registrar("login", quem.id, `${quem.nome} entrou${rota !== "geral" ? ` pela rota de teste /${rota}` : ""}`);
    const token = criarSessao(quem, "senha");
    const res = NextResponse.json({ usuario: { id: quem.id, nome: quem.nome, papel: quem.papel }, token: rota === "geral" ? undefined : token, rota });
    if (rota === "geral") res.cookies.set("codariafood_sessao", token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 12 * 60 * 60 });
    return res;
  };
  if (corpo.trocar_senha_dono && typeof corpo.trocar_senha_dono === "object") {
    const troca = corpo.trocar_senha_dono as Record<string, unknown>;
    const email = normalizarLogin(String(troca.email || ""));
    const senhaAtual = String(troca.senha_atual || "");
    const novaSenha = String(troca.nova_senha || "");
    if (!email.includes("@") || !senhaAtual || !novaSenha) return NextResponse.json({ erro: "Informe e-mail, senha atual e nova senha" }, { status: 400 });
    if (novaSenha.length < 6) return NextResponse.json({ erro: "A nova senha precisa ter pelo menos 6 caracteres" }, { status: 422 });
    if (novaSenha === senhaAtual) return NextResponse.json({ erro: "A nova senha precisa ser diferente da senha inicial" }, { status: 422 });
    const resultado = await trocarSenhaDonoNoCrm(email, senhaAtual, novaSenha);
    if (resultado.tipo === "indisponivel") return NextResponse.json({ erro: `A troca da senha inicial precisa de internet para confirmar no CRM (${resultado.motivo}). Nada foi alterado.` }, { status: 503 });
    if (resultado.tipo === "recusado") return NextResponse.json({ erro: resultado.erro }, { status: resultado.status });
    const dono = vincularDonoDoCrm(resultado.dono, novaSenha);
    registrar("login_dono_senha_trocada", dono.id, "Dono trocou a senha inicial no primeiro acesso; a cópia visível no CRM foi apagada");
    return responderSessao(dono);
  }
  if (login || senha) {
    if (!login || !senha) return NextResponse.json({ erro: "Informe usuário e senha" }, { status: 400 });
    const candidato = donoLocalPorLogin(login);
    const minutosBloqueio = candidato ? bloqueioLocalRestanteMinutos(candidato.login_bloqueado_ate) : 0;
    if (minutosBloqueio > 0) return NextResponse.json({ erro: `Muitas tentativas de login. Tente de novo em ${minutosBloqueio} minuto${minutosBloqueio === 1 ? "" : "s"}.` }, { status: 429 });
    const confereLocal = Boolean(candidato && conferirSenha(senha, candidato.senha_hash));
    if (login.includes("@")) {
      const resultado = await validarLoginDonoNoCrm(login, senha);
      if (resultado.tipo === "ok") {
        if (resultado.dono.precisaTrocarSenha) {
          return NextResponse.json({ precisa_trocar_senha: true, email: resultado.dono.email, nome: resultado.dono.nome });
        }
        return responderSessao(vincularDonoDoCrm(resultado.dono, senha));
      }
      if (resultado.tipo === "recusado" && (candidato?.origem_crm || resultado.status !== 401 || !confereLocal)) {
        if (candidato?.origem_crm && resultado.status === 401) registrarFalhaLocal(candidato.id, candidato.login_falhas);
        return NextResponse.json({ erro: resultado.erro }, { status: resultado.status });
      }
      if (resultado.tipo === "indisponivel" && !candidato) {
        return NextResponse.json({ erro: `Primeiro acesso do dono precisa de internet para confirmar no CRM (${resultado.motivo}). Depois do primeiro vínculo, o login funciona offline.` }, { status: 503 });
      }
    }
    if (!candidato || !confereLocal) {
      if (candidato) registrarFalhaLocal(candidato.id, candidato.login_falhas);
      return NextResponse.json({ erro: "Usuário ou senha não conferem" }, { status: 401 });
    }
    limparFalhasLocais(candidato.id);
    return responderSessao(candidato);
  } else {
    if (!modoDemo()) return NextResponse.json({ erro: "PIN rápido é só do modo demo. Entre com usuário e senha." }, { status: 403 });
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
