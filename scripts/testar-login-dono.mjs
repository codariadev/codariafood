import { createServer } from "node:http";

const base = process.env.CODARIAFOOD_URL || "http://localhost:3100";
const portaCrm = Number(process.env.CRM_SIMULADO_PORTA || 3199);
let falhas = 0;
function afirmar(condicao, mensagem) {
  if (condicao) console.log(`ok - ${mensagem}`);
  else {
    falhas += 1;
    console.error(`FALHOU - ${mensagem}`);
  }
}

let senhaAtualCrm = "SenhaInicial123";
let precisaTrocar = true;
let revogado = false;
const crm = createServer((req, res) => {
  let corpo = "";
  req.on("data", (parte) => (corpo += parte));
  req.on("end", () => {
    const dados = JSON.parse(corpo || "{}");
    const responder = (status, objeto) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(objeto));
    };
    if (req.headers.authorization !== "Bearer chave-caixa-teste") return responder(401, { ok: false, erro: "Chave inválida" });
    const dono = { nome: "Maria Dono", email: "maria@restaurante.com", telefone: "", nomeNegocio: "Restaurante Teste", precisaTrocarSenha: precisaTrocar };
    if (req.url === "/codariafood/login-dono") {
      if (dados.email !== dono.email || dados.senha !== senhaAtualCrm) return responder(401, { ok: false, erro: "E-mail ou senha inválidos" });
      if (revogado) return responder(403, { ok: false, erro: "Acesso revogado. Fale com a CodariaDev para reativar.", revogado: true });
      return responder(200, { ok: true, dono });
    }
    if (req.url === "/codariafood/login-dono/trocar-senha") {
      if (dados.email !== dono.email || dados.senhaAtual !== senhaAtualCrm) return responder(401, { ok: false, erro: "E-mail ou senha inválidos" });
      senhaAtualCrm = dados.novaSenha;
      precisaTrocar = false;
      return responder(200, { ok: true, dono: { ...dono, precisaTrocarSenha: false } });
    }
    return responder(404, { ok: false, erro: "Rota desconhecida" });
  });
});
await new Promise((resolve) => crm.listen(portaCrm, resolve));
console.log(`CRM simulado em http://localhost:${portaCrm} — suba o CodariaFood com CODARIAFOOD_SINCRONIA_URL=http://localhost:${portaCrm} CODARIAFOOD_SINCRONIA_CHAVE=chave-caixa-teste e uma pasta data nova.`);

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
afirmar(primeiro.status === 200 && primeiro.dados.precisa_trocar_senha === true && !primeiro.cookie, "primeiro acesso com senha inicial pede troca e não abre sessão");

const troca = await login({ trocar_senha_dono: { email: "maria@restaurante.com", senha_atual: "SenhaInicial123", nova_senha: "minhaSenha456" } });
afirmar(troca.status === 200 && troca.dados.usuario?.papel === "dono" && Boolean(troca.cookie), "troca da senha inicial entra como dono");
afirmar(precisaTrocar === false && senhaAtualCrm === "minhaSenha456", "CRM simulado registrou a troca (cópia visível apagada no CRM real)");

const inicialDeNovo = await login({ usuario: "maria@restaurante.com", senha: "SenhaInicial123" });
afirmar(inicialDeNovo.status === 401, "senha inicial não entra mais depois da troca");

const pinDono = await login({ pin: "1000" });
afirmar(pinDono.status === 403, "PIN de fábrica do dono deixa de valer depois do vínculo");

await new Promise((resolve) => crm.close(resolve));
const offline = await login({ usuario: "maria@restaurante.com", senha: "minhaSenha456" });
afirmar(offline.status === 200 && offline.dados.usuario?.papel === "dono", "login do dono funciona offline pelo hash local");
const offlineErrada = await login({ usuario: "maria@restaurante.com", senha: "senha-errada" });
afirmar(offlineErrada.status === 401, "senha errada offline é recusada");

if (falhas) {
  console.error(`${falhas} verificação(ões) falharam`);
  process.exit(1);
}
console.log("Login do dono: primeiro acesso, troca obrigatória, vínculo e offline ok.");
