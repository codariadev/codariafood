import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dono = readFileSync(path.join(raiz, "src/app/telas/dono.tsx"), "utf8");
const css = readFileSync(path.join(raiz, "src/app/globals.css"), "utf8");
const rota = readFileSync(path.join(raiz, "src/app/api/acoes/route.ts"), "utf8");
let total = 0;
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(mensagem);
  total += 1;
  console.log("ok -", mensagem);
}

const modal = dono.slice(dono.indexOf('{modal === "config-sincronia"'), dono.indexOf('{modal === "config-backup"'));
afirmar(modal.includes("Tudo numa tela só, sem rolagem"), "copia na nuvem sem rolagem");
afirmar(modal.includes("copia-nuvem-grade") && modal.includes("1180"), "duas colunas em janela larga");
afirmar(modal.includes("slice(paginaCopias * 4, paginaCopias * 4 + 4)"), "copias paginadas de 4 em 4");
afirmar(modal.includes("Anteriores") && modal.includes("Próximas") && modal.includes("4 cópias por página"), "paginacao das copias visivel");
afirmar(!modal.includes("overflowY"), "lista de copias sem barra de rolagem propria");
afirmar(modal.indexOf("Suporte Codaria") < modal.indexOf("Chave de acesso do restaurante"), "chave de acesso so dentro do suporte");
afirmar(modal.includes("suporteAberto && suporteLiberado") && modal.includes("Liberar suporte"), "suporte atras da senha mestre");
afirmar(rota.includes('"verificar_senha_mestre"') && rota.includes("suporte_liberado: true"), "servidor confere a senha mestre para liberar suporte");
afirmar(css.includes(".copia-nuvem-grade") && css.includes("@media (max-width: 760px)"), "layout da copia com grade e quebra mobile");
console.log(`Copia na nuvem layout: ${total} verificacoes OK`);
