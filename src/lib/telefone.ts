export function somenteDigitos(valor: string) {
  return String(valor || "").replace(/\D/g, "");
}
export function mascaraTelefone(valor: string) {
  let digitos = somenteDigitos(valor);
  if (digitos.length > 11 && digitos.startsWith("55")) digitos = digitos.slice(2);
  digitos = digitos.slice(0, 11);
  if (digitos.length <= 2) return digitos ? `(${digitos}` : "";
  if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  if (digitos.length <= 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
}
export function formatarTelefone(valor: string) {
  const digitos = somenteDigitos(valor);
  return digitos.length >= 10 ? mascaraTelefone(digitos) : String(valor || "");
}
export function pareceTelefone(valor: string) {
  const texto = String(valor || "").trim();
  return /^[+\d(][\d\s()+-]*$/.test(texto) && somenteDigitos(texto).length >= 3;
}
export function mascaraIdentificador(valor: string) {
  return pareceTelefone(valor) ? mascaraTelefone(valor) : String(valor || "").toLowerCase().replace(/\s/g, "");
}
export function normalizarLogin(valor: string) {
  const texto = String(valor || "").trim().toLowerCase();
  if (pareceTelefone(texto)) {
    let digitos = somenteDigitos(texto);
    if (digitos.length > 11 && digitos.startsWith("55")) digitos = digitos.slice(2);
    return digitos;
  }
  return texto.replace(/\s/g, "");
}
