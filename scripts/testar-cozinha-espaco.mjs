import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tela = readFileSync(path.join(raiz, "src/app/tela.tsx"), "utf8");
const cozinha = readFileSync(path.join(raiz, "src/app/telas/cozinha.tsx"), "utf8");
let total = 0;
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  total += 1;
  console.log("ok -", mensagem);
}

afirmar(tela.includes('papel === "cozinha" && (e.key === " " || e.code === "Space")'), "Espaco tratado so na cozinha");
afirmar(tela.includes("e.preventDefault()") && tela.includes("silenciarSomCozinha()"), "Espaco silencia sem rolar a tela");
afirmar(tela.includes("activeElement") && tela.includes("blur"), "Espaco nao ativa botao focado");
afirmar(tela.includes("!e.repeat"), "segurar Espaco nao repete o silencio");
afirmar(!tela.includes('e.key === "Enter" && !numeroDigitado && papel === "cozinha"'), "Enter sem numero nao silencia mais");
afirmar(cozinha.includes("aperte Espaço para silenciar o aviso"), "banner avisa Espaco");
afirmar(!cozinha.includes("Enter sem número silencia"), "texto antigo removido");
afirmar(cozinha.includes(">Próximos</h2>"), "bloco da direita so Proximos");
afirmar(!cozinha.includes("Aguardando preparo") && !cozinha.includes("Em preparo / prontos"), "sem secoes extras na direita");
afirmar(!cozinha.includes("min de espera") && !cozinha.includes("item(ns)"), "sem espera e contagem na direita");
const telaCheckout = readFileSync(path.join(raiz, "src/app/tela.tsx"), "utf8");
afirmar(telaCheckout.includes("forma: primeiraGarcom?.forma"), "conferencia autopreenche forma do garcom");
afirmar(telaCheckout.includes("valorForma: primeiraGarcom ? emReais(primeiraGarcom.valor_centavos)"), "conferencia autopreenche valor do garcom");
afirmar(telaCheckout.includes("conferenciaCompleta") && telaCheckout.includes("Confirmar conferência"), "caixa so confere e confirma");
afirmar(telaCheckout.includes("{!conferenciaCompleta && <>"), "sem controles de pagamento na conferencia completa");
console.log(`Cozinha Espaco: ${total} verificacoes OK`);
