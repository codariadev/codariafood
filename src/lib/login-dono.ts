import { randomBytes } from "node:crypto";
import { conferirSenha, db, hashPin, hashSenha, registrar, Usuario } from "@/lib/db";
import { chaveSincronia, enderecoSincronia, enderecoValido, gravarVinculoAutomatico, instalacao } from "@/lib/sincronia";

export type DonoCrm = {
  nome: string;
  email: string;
  telefone: string;
  nomeNegocio: string;
  precisaTrocarSenha: boolean;
};

export type ResultadoCrm =
  | { tipo: "ok"; dono: DonoCrm }
  | { tipo: "recusado"; status: number; erro: string }
  | { tipo: "indisponivel"; motivo: string };

async function chamarCrm(caminho: string, corpo: Record<string, unknown>, comChave = true): Promise<ResultadoCrm> {
  const endereco = enderecoSincronia();
  const chave = comChave ? chaveSincronia() : "";
  if (!enderecoValido(endereco)) {
    return { tipo: "indisponivel", motivo: "endereço do serviço precisa ser https" };
  }
  try {
    const resposta = await fetch(`${endereco}${caminho}`, {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", ...(chave ? { Authorization: `Bearer ${chave}` } : {}) },
      body: JSON.stringify({ ...corpo, instalacao: instalacao() }),
    });
    const dados = await resposta.json().catch(() => ({}));
    const erroChave = dados.chaveInvalida || /chave de acesso inv/i.test(String(dados.erro || ""));
    if (chave && resposta.status === 401 && erroChave) {
      return chamarCrm(caminho, corpo, false);
    }
    if (resposta.ok && dados.vinculo?.chaveCaixa) {
      gravarVinculoAutomatico(String(dados.vinculo.chaveCaixa), endereco);
    }
    if (resposta.ok && dados.ok && dados.dono) {
      return {
        tipo: "ok",
        dono: {
          nome: String(dados.dono.nome || "Dono"),
          email: String(dados.dono.email || "").trim().toLowerCase(),
          telefone: String(dados.dono.telefone || ""),
          nomeNegocio: String(dados.dono.nomeNegocio || ""),
          precisaTrocarSenha: Boolean(dados.dono.precisaTrocarSenha),
        },
      };
    }
    if (resposta.status >= 500) {
      return { tipo: "indisponivel", motivo: `o CRM respondeu HTTP ${resposta.status}` };
    }
    const erroCrm = String(dados.erro || dados.error || "").trim();
    return {
      tipo: "recusado",
      status: resposta.status,
      erro: /chave de acesso inv/i.test(erroCrm)
        ? "A chave deste caixa foi revogada ou o CRM chamado não é o mesmo onde o login foi criado. Gere uma senha inicial nova no CRM (Admin CodariaFood → Login do dono) e entre com ela para revincular este caixa."
        : erroCrm || `O CRM recusou o login (HTTP ${resposta.status}) sem detalhar o motivo. Confira se a senha inicial visível no Admin CodariaFood é a mais recente.`,
    };
  } catch (erro) {
    const nome = erro instanceof Error ? erro.name : "";
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    const motivo = nome === "TimeoutError" || /timed?\s*out/i.test(mensagem)
      ? "o CRM não respondeu em 8 segundos"
      : /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|network/i.test(mensagem)
        ? "sem internet neste caixa ou CRM inacessível"
        : `falha ao chamar o CRM: ${mensagem}`;
    return { tipo: "indisponivel", motivo };
  }
}

export function validarLoginDonoNoCrm(email: string, senha: string): Promise<ResultadoCrm> {
  return chamarCrm("/codariafood/login-dono", { email, senha });
}

export function trocarSenhaDonoNoCrm(email: string, senhaAtual: string, novaSenha: string): Promise<ResultadoCrm> {
  return chamarCrm("/codariafood/login-dono/trocar-senha", { email, senhaAtual, novaSenha });
}

type LinhaDono = Usuario & { login: string | null; origem_crm: number };

export function donoLocalPorLogin(login: string): (LinhaDono & { senha_hash: string | null; login_falhas: number; login_bloqueado_ate: string | null }) | undefined {
  return db
    .prepare(
      "SELECT id,nome,papel,ativo,login,senha_hash,origem_crm,login_falhas,login_bloqueado_ate FROM usuarios WHERE ativo=1 AND lower(login)=?",
    )
    .get(login) as (LinhaDono & { senha_hash: string | null; login_falhas: number; login_bloqueado_ate: string | null }) | undefined;
}

export function vincularDonoDoCrm(dono: DonoCrm, senhaDigitada: string): Usuario {
  const email = dono.email.trim().toLowerCase();
  const existente =
    (db.prepare("SELECT id,nome,papel,ativo,login,origem_crm,senha_hash FROM usuarios WHERE lower(login)=?").get(email) as (LinhaDono & { senha_hash: string | null }) | undefined) ||
    (db
      .prepare("SELECT id,nome,papel,ativo,login,origem_crm,senha_hash FROM usuarios WHERE papel='dono' AND ativo=1 ORDER BY origem_crm DESC, id LIMIT 1")
      .get() as (LinhaDono & { senha_hash: string | null }) | undefined);
  const senhaHash = hashSenha(senhaDigitada);
  if (existente) {
    const senhaMudou = !conferirSenha(senhaDigitada, existente.senha_hash) ? 1 : 0;
    db.prepare(
      "UPDATE usuarios SET nome=?, papel='dono', ativo=1, login=?, senha_hash=?, origem_crm=1, login_falhas=0, login_bloqueado_ate=NULL, sessao_versao=sessao_versao+? WHERE id=?",
    ).run(dono.nome || existente.nome, email, senhaHash, senhaMudou, existente.id);
    registrar("login_dono_crm_vinculado", existente.id, `Login do dono vinculado ao CRM (${email}); senha guardada só como hash neste caixa`);
    return { id: existente.id, nome: dono.nome || existente.nome, papel: "dono", ativo: 1 };
  }
  const pinAleatorio = String(10000000 + (randomBytes(4).readUInt32BE(0) % 89999999));
  const resultado = db
    .prepare(
      "INSERT INTO usuarios(nome,papel,pin_hash,ativo,criado_em,login,senha_hash,origem_crm,pin_padrao) VALUES(?,?,?,?,?,?,?,1,0)",
    )
    .run(dono.nome || "Dono", "dono", hashPin(pinAleatorio), 1, new Date().toISOString(), email, senhaHash);
  const id = Number(resultado.lastInsertRowid);
  registrar("login_dono_crm_vinculado", id, `Login do dono criado neste caixa a partir do CRM (${email}); senha guardada só como hash`);
  return { id, nome: dono.nome || "Dono", papel: "dono", ativo: 1 };
}

export function bloqueioLocalRestanteMinutos(bloqueadoAte: string | null | undefined): number {
  if (!bloqueadoAte) return 0;
  const restante = new Date(bloqueadoAte).getTime() - Date.now();
  return restante > 0 ? Math.max(1, Math.ceil(restante / 60000)) : 0;
}

export function registrarFalhaLocal(usuarioId: number, falhasAtuais: number) {
  const falhas = Math.max(0, falhasAtuais) + 1;
  const bloqueadoAte = falhas >= 5 ? new Date(Date.now() + 15 * 60000).toISOString() : null;
  db.prepare("UPDATE usuarios SET login_falhas=?, login_bloqueado_ate=? WHERE id=?").run(falhas, bloqueadoAte, usuarioId);
  return { falhas, bloqueadoAte };
}

export function limparFalhasLocais(usuarioId: number) {
  db.prepare("UPDATE usuarios SET login_falhas=0, login_bloqueado_ate=NULL WHERE id=?").run(usuarioId);
}
