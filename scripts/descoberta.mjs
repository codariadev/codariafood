import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";

export const PORTA_DESCOBERTA = 3101;
export const MARCA_DESCOBERTA = "codariafood-caixa-v1";

function destinosBroadcast() {
  const destinos = new Set(["255.255.255.255"]);
  for (const interfaces of Object.values(networkInterfaces())) {
    for (const rede of interfaces || []) {
      if (rede.family !== "IPv4" || rede.internal || !rede.netmask) continue;
      const ip = rede.address.split(".").map(Number);
      const mascara = rede.netmask.split(".").map(Number);
      if (ip.length !== 4 || mascara.length !== 4) continue;
      destinos.add(ip.map((parte, i) => (parte & mascara[i]) | (~mascara[i] & 255)).join("."));
    }
  }
  return [...destinos];
}

export function iniciarAnuncioCaixa({ id, nome, porta = 3100, versao = "", registrar = () => {} }) {
  const socket = createSocket({ type: "udp4", reuseAddr: true });
  let nomeAtual = nome || "CodariaFood";
  let pronto = false;
  let fechado = false;
  const errosRegistrados = new Set();

  function anunciar(destinoUnico = "", portaDestino = PORTA_DESCOBERTA) {
    if (!pronto || fechado) return;
    const mensagem = Buffer.from(JSON.stringify({
      marca: MARCA_DESCOBERTA,
      id,
      nome: nomeAtual,
      porta,
      versao,
    }));
    const destinos = destinoUnico ? [destinoUnico] : destinosBroadcast();
    for (const destino of destinos) {
      socket.send(mensagem, destinoUnico ? portaDestino : PORTA_DESCOBERTA, destino, (erro) => {
        if (erro && !errosRegistrados.has(destino)) { errosRegistrados.add(destino); registrar(`Descoberta: nao consegui anunciar em ${destino}: ${erro.message}`); }
      });
    }
  }

  socket.on("error", (erro) => registrar(`Descoberta automatica indisponivel: ${erro.message}`));
  socket.on("message", (mensagem, origem) => {
    try {
      const pedido = JSON.parse(mensagem.toString("utf8"));
      if (pedido?.marca === "codariafood-procura-v1") anunciar(origem.address, origem.port);
    } catch {
      // Pacotes de outros programas na mesma porta nao interessam.
    }
  });
  socket.bind(PORTA_DESCOBERTA, "0.0.0.0", () => {
    try { socket.setBroadcast(true); } catch { }
    pronto = true;
    registrar(`Descoberta automatica ativa na rede local (UDP ${PORTA_DESCOBERTA}).`);
    anunciar();
  });

  const intervalo = setInterval(() => anunciar(), 2000);
  intervalo.unref?.();

  return {
    atualizarNome(novoNome) {
      if (novoNome && novoNome !== nomeAtual) {
        nomeAtual = novoNome;
        anunciar();
      }
    },
    anunciar,
    fechar() {
      fechado = true;
      clearInterval(intervalo);
      try { socket.close(); } catch { }
    },
  };
}
