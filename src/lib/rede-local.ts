import { networkInterfaces } from "node:os";

function pontuacao(nome: string, endereco: string) {
  let pontos = 0;
  if (endereco.startsWith("192.168.")) pontos += 40;
  else if (endereco.startsWith("10.")) pontos += 30;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(endereco)) pontos += 20;
  else if (endereco.startsWith("169.254.")) pontos -= 50;
  if (/wi-?fi|wlan|wireless/i.test(nome)) pontos += 10;
  if (/ethernet|eth\d|en\d/i.test(nome)) pontos += 8;
  if (/virtual|vmware|virtualbox|hyper-v|docker|wsl|loopback|tailscale|zerotier|hamachi/i.test(nome)) pontos -= 30;
  return pontos;
}

export function ipRedeLocal() {
  const candidatos: { nome: string; endereco: string; pontos: number }[] = [];
  for (const [nome, interfaces] of Object.entries(networkInterfaces())) {
    for (const rede of interfaces || []) {
      if (rede.family !== "IPv4" || rede.internal) continue;
      candidatos.push({ nome, endereco: rede.address, pontos: pontuacao(nome, rede.address) });
    }
  }
  candidatos.sort((a, b) => b.pontos - a.pontos);
  return candidatos[0]?.endereco || "";
}

export function enderecoCaixaRedeLocal(porta = 3100) {
  const ip = ipRedeLocal();
  return ip ? `http://${ip}:${porta}` : "";
}
