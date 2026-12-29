import { spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { comandoFirewallWindows, comandosFirewalld, comandosUfw } from "./firewall.mjs";
import { decodificarPng, gerarIco, TAMANHOS_ICO } from "./gerar-icone.mjs";

const raizRepo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let passaram = 0;
function afirmar(condicao, mensagem) {
  if (!condicao) throw new Error(`FALHOU: ${mensagem}`);
  passaram++;
  console.log(`ok ${passaram} - ${mensagem}`);
}
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function portaLivre() {
  const servidor = createServer();
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  const porta = servidor.address().port;
  await new Promise((r) => servidor.close(r));
  return porta;
}

async function buscarBuild(porta) {
  try {
    const resposta = await fetch(`http://127.0.0.1:${porta}/api/login`, { signal: AbortSignal.timeout(1500) });
    const dados = await resposta.json().catch(() => ({}));
    return resposta.ok ? String(dados.build_id || "") : "";
  } catch { return ""; }
}

async function aguardarBuild(porta, build, limiteMs = 60000) {
  const limite = Date.now() + limiteMs;
  while (Date.now() < limite) {
    if ((await buscarBuild(porta)) === build) return true;
    await esperar(500);
  }
  return false;
}

function montarPacote(pasta, { versao, build, quebrado = false }) {
  mkdirSync(path.join(pasta, "scripts"), { recursive: true });
  mkdirSync(path.join(pasta, "node_modules", "next"), { recursive: true });
  mkdirSync(path.join(pasta, "node_modules", "react"), { recursive: true });
  mkdirSync(path.join(pasta, "public"), { recursive: true });
  mkdirSync(path.join(pasta, "data"), { recursive: true });
  writeFileSync(path.join(pasta, "pacote-pronto.json"), JSON.stringify({ versao, build_id: build }, null, 2) + "\n");
  writeFileSync(path.join(pasta, "package.json"), JSON.stringify({ name: "codariafood", version: versao }, null, 2) + "\n");
  writeFileSync(path.join(pasta, "node_modules", "next", "package.json"), JSON.stringify({ name: "next", version: "0.0.0-teste" }) + "\n");
  writeFileSync(path.join(pasta, "node_modules", "react", "package.json"), JSON.stringify({ name: "react", version: "0.0.0-teste" }) + "\n");
  writeFileSync(path.join(pasta, "server.js"), quebrado
    ? "console.error('build quebrado de proposito'); process.exit(1);\n"
    : [
      "const http = require('node:http');",
      "const fs = require('node:fs');",
      "const path = require('node:path');",
      "const pacote = JSON.parse(fs.readFileSync(path.join(__dirname, 'pacote-pronto.json'), 'utf8'));",
      "http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ sistema: 'codariafood', build_id: pacote.build_id, nome_estabelecimento: 'Teste' })); }).listen(Number(process.env.PORT || 3100), '0.0.0.0');",
      "",
    ].join("\n"));
  for (const arquivo of ["iniciar.mjs", "descoberta.mjs", "atualizar-sistema.mjs", "encerrar-servidor-antigo.mjs", "firewall.mjs"]) {
    cpSync(path.join(raizRepo, "scripts", arquivo), path.join(pasta, "scripts", arquivo));
  }
  writeFileSync(path.join(pasta, "scripts", "abrir.mjs"), "process.exit(0);\n");
  for (const arquivo of ["instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh"]) {
    cpSync(path.join(raizRepo, arquivo), path.join(pasta, arquivo));
    chmodSync(path.join(pasta, arquivo), 0o755);
  }
  cpSync(path.join(raizRepo, "public", "icon.png"), path.join(pasta, "public", "icon.png"));
  return pasta;
}

function ambiente(porta, home) {
  return {
    ...process.env,
    HOME: home,
    DISPLAY: "",
    CODARIAFOOD_PORTA: String(porta),
    CODARIAFOOD_SEM_SYSTEMD: "1",
    CODARIAFOOD_SEM_SERVICO: "1",
    CODARIAFOOD_SEM_FIREWALL: "1",
    CODARIAFOOD_NAO_ABRIR_NAVEGADOR: "1",
    CODARIAFOOD_ATUALIZACAO_URL: "http://127.0.0.1:9/manifesto.json",
    CODARIAFOOD_HEALTH_PRAZO_MS: "20000",
    CODARIAFOOD_HEALTH_TENTATIVAS: "8",
  };
}

function rodar(comando, args, opcoes) {
  return spawnSync(comando, args, { encoding: "utf8", timeout: 120000, ...opcoes });
}

async function encerrar(raiz, porta, home) {
  rodar(process.execPath, [path.join(raiz, "scripts", "encerrar-servidor-antigo.mjs"), "--raiz", raiz, "--motivo", "fim do teste"], { env: ambiente(porta, home) });
  await esperar(800);
}

const temporario = mkdtempSync(path.join(os.tmpdir(), "codariafood-auditoria-b-"));
console.log(`Pasta temporaria do teste: ${temporario}`);
try {
  const ico = gerarIco(readFileSync(path.join(raizRepo, "public", "icon.png")));
  afirmar(ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1, "ICO com cabecalho valido");
  afirmar(ico.readUInt16LE(4) === TAMANHOS_ICO.length, "ICO multi-tamanho com 7 entradas");
  for (let i = 0; i < TAMANHOS_ICO.length; i++) {
    const base = 6 + i * 16;
    const tamanho = ico[base] === 0 ? 256 : ico[base];
    afirmar(tamanho === TAMANHOS_ICO[i] && ico.readUInt16LE(base + 6) === 32, `ICO entrada ${tamanho}x${tamanho} 32 bits`);
    const bytes = ico.readUInt32LE(base + 8);
    const deslocamento = ico.readUInt32LE(base + 12);
    const imagem = decodificarPng(ico.subarray(deslocamento, deslocamento + bytes));
    afirmar(imagem.largura === tamanho && imagem.altura === tamanho, `ICO PNG interno ${tamanho}x${tamanho}`);
    let transparentes = 0;
    let opacos = 0;
    let rgbSobTransparente = 0;
    for (let p = 0; p < imagem.pixels.length; p += 4) {
      if (imagem.pixels[p + 3] === 0) {
        transparentes++;
        if (imagem.pixels[p] || imagem.pixels[p + 1] || imagem.pixels[p + 2]) rgbSobTransparente++;
      }
      if (imagem.pixels[p + 3] === 255) opacos++;
    }
    afirmar((tamanho < 48 || transparentes > 0) && opacos > 0 && rgbSobTransparente === 0, `ICO ${tamanho} transparente sem RGB branco sob alfa zero`);
  }

  const comandoWin = comandoFirewallWindows();
  afirmar(comandoWin.includes("-RemoteAddress LocalSubnet") && comandoWin.includes("Domain,Private,Public"), "firewall Windows so rede local (LocalSubnet) com Domain/Private/Public");
  afirmar(comandosUfw().every((c) => c.includes("allow from ") && c.includes("to any port")), "firewall ufw so das faixas locais");
  afirmar(comandosFirewalld().filter((c) => c.includes("rich-rule")).every((c) => c.includes("source address=")), "firewall firewalld so das faixas locais");

  for (const arquivo of ["instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh"]) {
    afirmar((statSync(path.join(raizRepo, arquivo)).mode & 0o111) !== 0, `${arquivo} executavel na origem`);
  }
  const gerador = readFileSync(path.join(raizRepo, "scripts", "gerar-pacote.mjs"), "utf8");
  afirmar(gerador.includes("chmodSync(path.join(destino, executavel), 0o755)") && gerador.includes('"-tvzf"'), "gerador garante e confere .sh executavel dentro do tar");
  const pastaTar = path.join(temporario, "pacote-tar");
  montarPacote(pastaTar, { versao: "9.9.9", build: "build-tar" });
  const arquivoTar = path.join(temporario, "pacote.tar.gz");
  afirmar(rodar("tar", ["-czf", arquivoTar, "-C", temporario, "pacote-tar"]).status === 0, "tar de teste gerado");
  const listaTar = rodar("tar", ["-tvzf", arquivoTar]).stdout;
  for (const arquivo of ["instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh"]) {
    const linha = listaTar.split(/\r?\n/).find((l) => l.endsWith(`pacote-tar/${arquivo}`));
    afirmar(Boolean(linha) && /^[-d][rwx-]{2}x/.test(linha), `${arquivo} executavel dentro do tar`);
  }

  const instalarWin = readFileSync(path.join(raizRepo, "instalar-windows.ps1"), "utf8");
  afirmar(instalarWin.includes("-RestartCount 3") && instalarWin.includes("-RestartInterval"), "tarefa Windows com RestartCount/RestartInterval");
  afirmar(instalarWin.includes("-Encoding Unicode") && !instalarWin.includes("-Encoding ASCII"), "VBS gravado em UTF-16 (Unicode), sem ASCII");
  afirmar(instalarWin.indexOf("Validar-Pacote") < instalarWin.indexOf("Encerrar-ServidorAntigoFood -Motivo"), "instalador Windows valida antes de encerrar");
  const desinstalarWin = readFileSync(path.join(raizRepo, "desinstalar-windows.ps1"), "utf8");
  afirmar(["Programs", "Startup", "HKCU:", "Remove-NetFirewallRule", "encerrar-servidor-antigo"].every((t) => desinstalarWin.includes(t)), "desinstalador Windows remove menu/inicializar/registro/firewall e para o servidor proprio");
  afirmar(!existsSync(path.join(raizRepo, "scripts", "remover-codariafood.ps1")), "remover-codariafood fora do pacote (apagava dados sem conferir)");

  const portaSilenciosa = await portaLivre();
  const homeSilenciosa = path.join(temporario, "home-silenciosa");
  mkdirSync(homeSilenciosa, { recursive: true });
  const raizSilenciosa = montarPacote(path.join(temporario, "caixa-silenciosa"), { versao: "1.0.3", build: "build-1" });
  writeFileSync(path.join(raizSilenciosa, "data", "marcador.txt"), "dados-preservados");
  writeFileSync(path.join(raizSilenciosa, ".env.local"), "SEGREDO=teste\n");
  const staging = path.join(raizSilenciosa, ".atualizacao", "nova", "codariafood-1.0.4");
  montarPacote(staging, { versao: "1.0.4", build: "build-2-quebrado", quebrado: true });
  writeFileSync(path.join(raizSilenciosa, ".atualizacao", "pendente.json"), JSON.stringify({ versao: "1.0.4", build_id: "build-2-quebrado", tentativas: 0 }) + "\n");
  const supervisor = spawn(process.execPath, [path.join(raizSilenciosa, "scripts", "iniciar.mjs")], {
    cwd: raizSilenciosa, env: ambiente(portaSilenciosa, homeSilenciosa), stdio: ["ignore", "pipe", "pipe"],
  });
  let saidaSupervisor = "";
  supervisor.stdout.on("data", (d) => { saidaSupervisor += d; });
  supervisor.stderr.on("data", (d) => { saidaSupervisor += d; });
  const voltou = await aguardarBuild(portaSilenciosa, "build-1", 60000);
  afirmar(voltou, `atualizacao silenciosa quebrada volta sozinha para build-1 (saida: ${saidaSupervisor.slice(-600)})`);
  const journal = JSON.parse(readFileSync(path.join(raizSilenciosa, ".atualizacao", "journal.json"), "utf8"));
  afirmar(journal.fase === "revertida", "journal marca revertida apos health falhar");
  afirmar(readFileSync(path.join(raizSilenciosa, "data", "marcador.txt"), "utf8") === "dados-preservados", "dados preservados no rollback silencioso");
  afirmar(existsSync(path.join(raizSilenciosa, ".env.local")), ".env.local preservado no rollback silencioso");
  const falhou = readdirSync(path.join(raizSilenciosa, ".atualizacao")).find((n) => n.startsWith("falhou-"));
  afirmar(Boolean(falhou) && JSON.parse(readFileSync(path.join(raizSilenciosa, ".atualizacao", falhou, "pacote-pronto.json"), "utf8")).build_id === "build-2-quebrado", "codigo que falhou guardado, nao apagado");
  await encerrar(raizSilenciosa, portaSilenciosa, homeSilenciosa);
  try { supervisor.kill(); } catch { }

  const portaParcial = await portaLivre();
  const homeParcial = path.join(temporario, "home-parcial");
  mkdirSync(homeParcial, { recursive: true });
  const raizParcial = montarPacote(path.join(temporario, "caixa-parcial"), { versao: "1.0.3", build: "build-1" });
  writeFileSync(path.join(raizParcial, "data", "marcador.txt"), "dados-preservados");
  const anteriorParcial = path.join(raizParcial, ".atualizacao", "anterior-teste");
  montarPacote(anteriorParcial, { versao: "1.0.3", build: "build-1" });
  rmSync(path.join(raizParcial, "server.js"));
  rmSync(path.join(raizParcial, "pacote-pronto.json"));
  writeFileSync(path.join(raizParcial, ".atualizacao", "journal.json"), JSON.stringify({
    fase: "movendo-nova", anterior: anteriorParcial, de_versao: "1.0.3", de_build: "build-1",
    para_versao: "1.0.4", para_build: "build-2-quebrado", tentativas: 0,
  }) + "\n");
  const supervisorParcial = spawn(process.execPath, [path.join(raizParcial, "scripts", "iniciar.mjs")], {
    cwd: raizParcial, env: ambiente(portaParcial, homeParcial), stdio: ["ignore", "pipe", "pipe"],
  });
  afirmar(await aguardarBuild(portaParcial, "build-1", 60000), "raiz parcial recuperada na abertura e build-1 responde");
  afirmar(readFileSync(path.join(raizParcial, "data", "marcador.txt"), "utf8") === "dados-preservados", "dados preservados na recuperacao de raiz parcial");
  await encerrar(raizParcial, portaParcial, homeParcial);
  try { supervisorParcial.kill(); } catch { }

  const portaManual = await portaLivre();
  const homeManual = path.join(temporario, "home manual");
  const areaTrabalho = path.join(homeManual, "Área de Trabalho");
  mkdirSync(path.join(homeManual, ".config"), { recursive: true });
  mkdirSync(areaTrabalho, { recursive: true });
  writeFileSync(path.join(homeManual, ".config", "user-dirs.dirs"), `XDG_DESKTOP_DIR="$HOME/Área de Trabalho"\n`);
  const destino = montarPacote(path.join(temporario, "caixa com espaco"), { versao: "1.0.3", build: "build-1" });
  writeFileSync(path.join(destino, "data", "marcador.txt"), "dados-preservados");
  const instalacao = rodar("bash", ["./instalar-linux.sh"], { cwd: destino, env: ambiente(portaManual, homeManual) });
  afirmar(instalacao.status === 0, `instalar-linux em caminho com espaco sobe (saida: ${(instalacao.stdout + instalacao.stderr).slice(-500)})`);
  afirmar(await aguardarBuild(portaManual, "build-1", 30000), "build-1 respondendo apos instalar");
  afirmar(existsSync(path.join(areaTrabalho, "CodariaFood.desktop")), "atalho criado na area de trabalho localizada");
  const autostart = readFileSync(path.join(homeManual, ".config", "autostart", "codariafood.desktop"), "utf8");
  afirmar(autostart.includes(`"${path.join(destino, "scripts", "iniciar.mjs")}"`), "autostart com caminho com espaco entre aspas");

  const fonteInvalida = path.join(temporario, "fonte-invalida");
  mkdirSync(fonteInvalida, { recursive: true });
  writeFileSync(path.join(fonteInvalida, "pacote-pronto.json"), JSON.stringify({ versao: "1.0.4", build_id: "build-invalido" }) + "\n");
  writeFileSync(path.join(fonteInvalida, "server.js"), "process.exit(1);\n");
  cpSync(path.join(raizRepo, "atualizar-linux.sh"), path.join(fonteInvalida, "atualizar-linux.sh"));
  const invalida = rodar("bash", [path.join(fonteInvalida, "atualizar-linux.sh"), fonteInvalida, destino], { cwd: fonteInvalida, env: ambiente(portaManual, homeManual) });
  afirmar(invalida.status !== 0, "atualizador manual recusa pacote incompleto");
  afirmar((await buscarBuild(portaManual)) === "build-1", "pacote invalido nao matou o servidor que estava no ar");

  const fonteQuebrada = montarPacote(path.join(temporario, "fonte-quebrada"), { versao: "1.0.4", build: "build-2-quebrado", quebrado: true });
  const quebrada = rodar("bash", [path.join(fonteQuebrada, "atualizar-linux.sh"), fonteQuebrada, destino], { cwd: fonteQuebrada, env: ambiente(portaManual, homeManual) });
  afirmar(quebrada.status !== 0, "atualizacao manual quebrada retorna erro");
  afirmar(await aguardarBuild(portaManual, "build-1", 30000), "rollback manual sobe build-1 de novo");
  afirmar(readFileSync(path.join(destino, "data", "marcador.txt"), "utf8") === "dados-preservados", "dados preservados no rollback manual");
  const journalManual = JSON.parse(readFileSync(path.join(destino, ".atualizacao", "journal-manual.json"), "utf8"));
  afirmar(journalManual.fase === "revertida", "journal manual marca revertida");
  afirmar(readdirSync(path.join(destino, ".atualizacao")).some((n) => n.startsWith("falhou-manual-")), "codigo manual que falhou guardado, nao apagado");

  const fonteBoa = montarPacote(path.join(temporario, "fonte-boa"), { versao: "1.0.4", build: "build-3" });
  const boa = rodar("bash", [path.join(fonteBoa, "atualizar-linux.sh"), fonteBoa, destino], { cwd: fonteBoa, env: ambiente(portaManual, homeManual) });
  afirmar(boa.status === 0, `atualizacao manual boa conclui (saida: ${(boa.stdout + boa.stderr).slice(-500)})`);
  afirmar(await aguardarBuild(portaManual, "build-3", 30000), "build-3 respondendo apos atualizacao manual");
  for (const arquivo of ["instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh"]) {
    afirmar((statSync(path.join(destino, arquivo)).mode & 0o111) !== 0, `${arquivo} executavel no destino apos atualizar`);
  }
  afirmar(readFileSync(path.join(destino, "data", "marcador.txt"), "utf8") === "dados-preservados", "dados preservados na atualizacao manual boa");

  const desinstalacao = rodar("bash", ["./desinstalar-linux.sh"], { cwd: destino, env: ambiente(portaManual, homeManual) });
  afirmar(desinstalacao.status === 0, `desinstalar-linux conclui (saida: ${(desinstalacao.stdout + desinstalacao.stderr).slice(-500)})`);
  await esperar(1000);
  afirmar((await buscarBuild(portaManual)) === "", "desinstalador parou o servidor proprio");
  afirmar(!existsSync(path.join(homeManual, ".config", "autostart", "codariafood.desktop")), "desinstalador removeu autostart");
  afirmar(!existsSync(path.join(homeManual, ".local", "share", "applications", "codariafood.desktop")), "desinstalador removeu atalho do menu");
  afirmar(!existsSync(path.join(areaTrabalho, "CodariaFood.desktop")), "desinstalador removeu atalho da area localizada");
  afirmar(!existsSync(path.join(homeManual, ".local", "share", "icons", "hicolor", "512x512", "apps", "codariafood.png")), "desinstalador removeu icone hicolor");
  afirmar(readFileSync(path.join(destino, "data", "marcador.txt"), "utf8") === "dados-preservados", "desinstalador nao apagou dados");

  console.log(`\n${passaram} afirmacoes passaram.`);
} finally {
  if (process.env.CODARIAFOOD_MANTER_TESTE !== "1") {
    rmSync(temporario, { recursive: true, force: true });
  } else {
    console.log(`Mantida pasta temporaria: ${temporario}`);
  }
}
