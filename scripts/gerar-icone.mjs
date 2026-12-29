import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, inflateSync } from "node:zlib";

const TABELA_CRC = (() => {
  const tabela = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c;
  }
  return tabela;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = TABELA_CRC[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function blocoPng(tipo, dados) {
  const cabecalho = Buffer.alloc(8);
  cabecalho.writeUInt32BE(dados.length, 0);
  cabecalho.write(tipo, 4, "ascii");
  const rodape = Buffer.alloc(4);
  rodape.writeUInt32BE(crc32(Buffer.concat([cabecalho.subarray(4), dados])), 0);
  return Buffer.concat([cabecalho, dados, rodape]);
}

export function decodificarPng(buffer) {
  if (buffer.length < 8 || buffer.readUInt32BE(0) !== 0x89504e47) throw new Error("Arquivo nao e PNG");
  let largura = 0;
  let altura = 0;
  let profundidade = 0;
  let tipoCor = 0;
  const partes = [];
  let posicao = 8;
  while (posicao + 8 <= buffer.length) {
    const tamanho = buffer.readUInt32BE(posicao);
    const tipo = buffer.toString("ascii", posicao + 4, posicao + 8);
    const dados = buffer.subarray(posicao + 8, posicao + 8 + tamanho);
    if (tipo === "IHDR") {
      largura = dados.readUInt32BE(0);
      altura = dados.readUInt32BE(4);
      profundidade = dados[8];
      tipoCor = dados[9];
      if (dados[12] !== 0) throw new Error("PNG entrelacado nao suportado pelo gerador de icone");
    } else if (tipo === "IDAT") {
      partes.push(dados);
    } else if (tipo === "IEND") {
      break;
    }
    posicao += 12 + tamanho;
  }
  if (!largura || profundidade !== 8 || ![2, 6].includes(tipoCor)) {
    throw new Error(`PNG do icone precisa ser RGB ou RGBA de 8 bits (veio tipo ${tipoCor}, ${profundidade} bits)`);
  }
  const canais = tipoCor === 6 ? 4 : 3;
  const bruto = inflateSync(Buffer.concat(partes));
  const passo = largura * canais;
  const pixels = Buffer.alloc(largura * altura * 4);
  let anterior = Buffer.alloc(passo);
  for (let y = 0; y < altura; y++) {
    const inicio = y * (passo + 1);
    const filtro = bruto[inicio];
    const linha = Buffer.from(bruto.subarray(inicio + 1, inicio + 1 + passo));
    for (let x = 0; x < passo; x++) {
      const esquerda = x >= canais ? linha[x - canais] : 0;
      const cima = anterior[x];
      const cimaEsquerda = x >= canais ? anterior[x - canais] : 0;
      let previsto = 0;
      if (filtro === 1) previsto = esquerda;
      else if (filtro === 2) previsto = cima;
      else if (filtro === 3) previsto = (esquerda + cima) >> 1;
      else if (filtro === 4) {
        const p = esquerda + cima - cimaEsquerda;
        const pa = Math.abs(p - esquerda);
        const pb = Math.abs(p - cima);
        const pc = Math.abs(p - cimaEsquerda);
        previsto = pa <= pb && pa <= pc ? esquerda : pb <= pc ? cima : cimaEsquerda;
      } else if (filtro !== 0) throw new Error(`Filtro PNG desconhecido: ${filtro}`);
      linha[x] = (linha[x] + previsto) & 0xff;
    }
    for (let x = 0; x < largura; x++) {
      const origem = x * canais;
      const destino = (y * largura + x) * 4;
      const alfa = canais === 4 ? linha[origem + 3] : 255;
      pixels[destino] = alfa === 0 ? 0 : linha[origem];
      pixels[destino + 1] = alfa === 0 ? 0 : linha[origem + 1];
      pixels[destino + 2] = alfa === 0 ? 0 : linha[origem + 2];
      pixels[destino + 3] = alfa;
    }
    anterior = linha;
  }
  return { largura, altura, pixels };
}

export function reduzirRgba(origem, tamanho) {
  const { largura, altura, pixels } = origem;
  if (largura === tamanho && altura === tamanho) return Buffer.from(pixels);
  const saida = Buffer.alloc(tamanho * tamanho * 4);
  for (let y = 0; y < tamanho; y++) {
    const y0 = Math.floor((y * altura) / tamanho);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * altura) / tamanho));
    for (let x = 0; x < tamanho; x++) {
      const x0 = Math.floor((x * largura) / tamanho);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * largura) / tamanho));
      let somaR = 0;
      let somaG = 0;
      let somaB = 0;
      let somaA = 0;
      let quantidade = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * largura + xx) * 4;
          const alfa = pixels[i + 3];
          somaR += pixels[i] * alfa;
          somaG += pixels[i + 1] * alfa;
          somaB += pixels[i + 2] * alfa;
          somaA += alfa;
          quantidade++;
        }
      }
      const destino = (y * tamanho + x) * 4;
      const alfaMedio = Math.round(somaA / quantidade);
      saida[destino + 3] = alfaMedio;
      if (somaA > 0) {
        saida[destino] = Math.round(somaR / somaA);
        saida[destino + 1] = Math.round(somaG / somaA);
        saida[destino + 2] = Math.round(somaB / somaA);
      }
    }
  }
  return saida;
}

export function codificarPng(tamanho, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0);
  ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const bruto = Buffer.alloc(tamanho * (tamanho * 4 + 1));
  for (let y = 0; y < tamanho; y++) {
    bruto[y * (tamanho * 4 + 1)] = 0;
    pixels.copy(bruto, y * (tamanho * 4 + 1) + 1, y * tamanho * 4, (y + 1) * tamanho * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    blocoPng("IHDR", ihdr),
    blocoPng("IDAT", deflateSync(bruto, { level: 9 })),
    blocoPng("IEND", Buffer.alloc(0)),
  ]);
}

export const TAMANHOS_ICO = [16, 24, 32, 48, 64, 128, 256];

export function gerarIco(pngOrigem) {
  const imagem = decodificarPng(pngOrigem);
  if (imagem.largura !== imagem.altura || imagem.largura < 256) {
    throw new Error(`Icone de origem precisa ser quadrado de pelo menos 256px (veio ${imagem.largura}x${imagem.altura})`);
  }
  const entradas = TAMANHOS_ICO.map((tamanho) => ({ tamanho, png: codificarPng(tamanho, reduzirRgba(imagem, tamanho)) }));
  const cabecalho = Buffer.alloc(6 + entradas.length * 16);
  cabecalho.writeUInt16LE(0, 0);
  cabecalho.writeUInt16LE(1, 2);
  cabecalho.writeUInt16LE(entradas.length, 4);
  let deslocamento = cabecalho.length;
  entradas.forEach((entrada, indice) => {
    const base = 6 + indice * 16;
    cabecalho[base] = entrada.tamanho >= 256 ? 0 : entrada.tamanho;
    cabecalho[base + 1] = entrada.tamanho >= 256 ? 0 : entrada.tamanho;
    cabecalho[base + 2] = 0;
    cabecalho[base + 3] = 0;
    cabecalho.writeUInt16LE(1, base + 4);
    cabecalho.writeUInt16LE(32, base + 6);
    cabecalho.writeUInt32LE(entrada.png.length, base + 8);
    cabecalho.writeUInt32LE(deslocamento, base + 12);
    deslocamento += entrada.png.length;
  });
  return Buffer.concat([cabecalho, ...entradas.map((e) => e.png)]);
}

const executadoDireto = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const origem = process.argv[2] ? path.resolve(process.argv[2]) : path.join(raiz, "public", "icon.png");
  const destino = process.argv[3] ? path.resolve(process.argv[3]) : path.join(raiz, "public", "icon.ico");
  const ico = gerarIco(readFileSync(origem));
  writeFileSync(destino, ico);
  console.log(`Icone gerado: ${destino} (${ico.length} bytes, tamanhos ${TAMANHOS_ICO.join("/")})`);
}
