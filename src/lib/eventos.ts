const ouvintes = new Set<(mensagem: string) => void>();
export function assinar(fn: (mensagem: string) => void) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}
export function avisar(tipo: string, detalhe: string) {
  const mensagem = JSON.stringify({ tipo, detalhe, em: new Date().toISOString() });
  for (const fn of ouvintes) fn(mensagem);
}
