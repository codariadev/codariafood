import { createServer } from "node:http";

const base = process.env.CODARIAFOOD_URL || "http://localhost:3100";
const portaCrm = Number(process.env.CRM_SIMULADO_PORTA || 3199);
let falhas = 0;
function afirmar(condicao, mensagem, detalhes = "") {
  if (condicao) console.log(`ok - ${mensagem}`);
  else {
    falhas += 1;
    console.error(`FALHOU - ${mensagem}${detalhes ? ` (${detalhes})` : ""}`);
  }
}

let senhaAtualCrm = "SenhaInicial123";
let precisaTrocar = true;
let revogado = false;
let chaveVinculada = "";
const CHAVE_GERADA = "cf_teste_vinculo_automatico";
const crm = createServer((req, res) => {
  let corpo = "";
  req.on("data", (parte) => (corpo += parte));
  req.on("end", () => {
    const dados = JSON.parse(corpo || "{}");
    const responder = (status, objeto) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(objeto));
    };
    const autorizacao = req.headers.authorization || "";
    if (autorizacao && autorizacao !== `Bearer ${chaveVinculada}`) return responder(401, { ok: false, erro: "Chave de acesso inválida ou revogada." });
    if (!autorizacao && !precisaTrocar) return responder(409, { ok: false, erro: "Este caixa ainda não está vinculado e a senha já foi trocada. Peça à CodariaDev uma senha inicial nova para vincular este caixa; o caixa anterior perde o acesso online." });
    const dono = { nome: "Maria Dono", email: "maria@restaurante.com", telefone: "", nomeNegocio: "Restaurante Teste", precisaTrocarSenha: precisaTrocar };
    if (req.url === "/codariafood/login-dono") {
      if (dados.email !== dono.email || dados.senha !== senhaAtualCrm) return responder(401, { ok: false, erro: "E-mail ou senha inválidos" });
      if (revogado) return responder(403, { ok: false, erro: "Acesso revogado. Fale com a CodariaDev para reativar.", revogado: true });
      return responder(200, { ok: true, dono });
    }
    if (req.url === "/codariafood/login-dono/trocar-senha") {
      if (dados.email !== dono.email || dados.senhaAtual !== senhaAtualCrm) return responder(401, { ok: false, erro: "E-mail ou senha inválidos" });
      senhaAtualCrm = dados.novaSenha;
      const vinculo = precisaTrocar && !autorizacao ? { chaveCaixa: CHAVE_GERADA } : undefined;
      if (vinculo) chaveVinculada = CHAVE_GERADA;
      precisaTrocar = false;
      return responder(200, { ok: true, dono: { ...dono, precisaTrocarSenha: false }, ...(vinculo ? { vinculo } : {}) });
    }
    return responder(404, { ok: false, erro: "Rota desconhecida" });
  });
});
await new Promise((resolve) => crm.listen(portaCrm, resolve));
console.log(`CRM simulado em http://localhost:${portaCrm} — suba o CodariaFood com CODARIAFOOD_SINCRONIA_URL=http://localhost:${portaCrm} CODARIAFOOD_SINCRONIA_CHAVE=chave-antiga-revogada (caixa com chave revogada no env) e uma pasta data nova.`);

async function login(corpo) {
  const r = await fetch(`${base}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, dados, cookie: (r.headers.get("set-cookie") || "").split(";")[0] };
}

const primeiro = await login({ usuario: "maria@restaurante.com", senha: "SenhaInicial123" });
afirmar(primeiro.status === 200 && primeiro.dados.precisa_trocar_senha === true && !primeiro.cookie, "primeiro acesso com senha inicial pede troca e não abre sessão", `${primeiro.status} ${JSON.stringify(primeiro.dados)}`);

const troca = await login({ trocar_senha_dono: { email: "maria@restaurante.com", senha_atual: "SenhaInicial123", nova_senha: "minhaSenha456" } });
afirmar(troca.status === 200 && troca.dados.usuario?.papel === "dono" && Boolean(troca.cookie), "troca da senha inicial entra como dono", `${troca.status} ${JSON.stringify(troca.dados)}`);
afirmar(precisaTrocar === false && senhaAtualCrm === "minhaSenha456", "CRM simulado registrou a troca (cópia visível apagada no CRM real)");

const inicialDeNovo = await login({ usuario: "maria@restaurante.com", senha: "SenhaInicial123" });
afirmar(inicialDeNovo.status === 401, "senha inicial não entra mais depois da troca", `${inicialDeNovo.status} ${JSON.stringify(inicialDeNovo.dados)}`);

afirmar(chaveVinculada === CHAVE_GERADA, "vínculo automático: CRM gerou a chave do caixa na troca, sem ninguém colar nada");

const pinDono = await login({ pin: "1000" });
afirmar([401, 403].includes(pinDono.status), "PIN de fábrica do dono deixa de valer depois do vínculo", `${pinDono.status} ${JSON.stringify(pinDono.dados)}`);

revogado = true;
const revogadoOnline = await login({ usuario: "maria@restaurante.com", senha: "minhaSenha456" });
afirmar(revogadoOnline.status === 403, "acesso revogado no CRM vale no próximo login online", `${revogadoOnline.status} ${JSON.stringify(revogadoOnline.dados)}`);
revogado = false;

await new Promise((resolve) => crm.close(resolve));
const offline = await login({ usuario: "maria@restaurante.com", senha: "minhaSenha456" });
afirmar(offline.status === 200 && offline.dados.usuario?.papel === "dono", "login do dono funciona offline pelo hash local", `${offline.status} ${JSON.stringify(offline.dados)}`);
const offlineErrada = await login({ usuario: "maria@restaurante.com", senha: "senha-errada" });
afirmar([401, 503].includes(offlineErrada.status) && Boolean(offlineErrada.dados.erro), "senha errada offline é recusada com causa", `${offlineErrada.status} ${JSON.stringify(offlineErrada.dados)}`);

if (falhas) {
  console.error(`${falhas} verificação(ões) falharam`);
  process.exit(1);
}
console.log("Login do dono: primeiro acesso, troca obrigatória, vínculo e offline ok.");
