import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gerarIco } from "./gerar-icone.mjs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pacote = JSON.parse(readFileSync(path.join(raiz, "package.json"), "utf8"));
const nome = `codariafood-${pacote.version}`;
const destinoBase = path.join(raiz, "dist-pacote");
const destino = path.join(destinoBase, nome);

function rodar(comando, args, opcoes = {}) {
  const resultado = spawnSync(comando, args, { cwd: raiz, stdio: "inherit", ...opcoes });
  if (resultado.status !== 0) process.exit(resultado.status ?? 1);
  return resultado;
}

function tamanho(pasta) {
  let total = 0;
  for (const item of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = path.join(pasta, item.name);
    total += item.isDirectory() ? tamanho(caminho) : statSync(caminho).size;
  }
  return total;
}

// Causa do pacote 0.3.15 quebrado (Cannot find module 'next'): com
// node_modules sendo um link para outra pasta, o Next gera
// .next/standalone/node_modules como link, e a copia/compactacao levava
// so a pasta vazia. Pacote completo tem que ser autossuficiente: sem
// dependencias reais nesta pasta, a geracao para aqui, nao entrega quebrado.
function ehLink(caminho) {
  try { return lstatSync(caminho).isSymbolicLink(); } catch { return false; }
}
if (ehLink(path.join(raiz, "node_modules"))) {
  console.error("node_modules e um link para outra pasta: o standalone sairia sem as dependencias (Cannot find module 'next' no cliente). Apague o link, rode npm ci nesta pasta e gere de novo.");
  process.exit(1);
}

const envExemplo = readFileSync(path.join(raiz, ".env.example"), "utf8");
for (const linha of envExemplo.split(/\r?\n/)) {
  const achado = linha.match(/^([A-Za-z0-9_]+)=(.*)$/);
  if (achado && achado[2].trim() !== "") { console.error(`.env.example com valor preenchido em ${achado[1]}: exemplo nunca leva segredo. Esvazie e gere de novo.`); process.exit(1); }
}
if (existsSync(path.join(raiz, "scripts", "remover-codariafood.ps1"))) { console.error("scripts/remover-codariafood.ps1 voltou: apaga dados sem conferir, nao entra no pacote."); process.exit(1); }
if (!process.argv.includes("--sem-build")) {
  const nextBin = createRequire(import.meta.url).resolve("next/dist/bin/next");
  rodar(process.execPath, [nextBin, "build"]);
}

const standalone = path.join(raiz, ".next", "standalone");
if (!existsSync(path.join(standalone, "server.js"))) {
  console.error("Build standalone nao encontrado. Rode npm install e tente de novo.");
  process.exit(1);
}
if (ehLink(path.join(standalone, "node_modules")) || !existsSync(path.join(standalone, "node_modules", "next", "package.json"))) {
  console.error("Standalone sem node_modules/next de verdade (link ou pasta vazia): pacote incompleto, geracao interrompida. Rode npm ci nesta pasta, apague .next e gere de novo.");
  process.exit(1);
}

rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
cpSync(standalone, destino, { recursive: true, dereference: true });
for (const lixo of ["src", "app-garcom", "data", "dist-pacote", "AGENTS.md", "next.config.ts", "postcss.config.mjs", "tsconfig.json", "tsconfig.tsbuildinfo", "package-lock.json", "next-env.d.ts"]) {
  rmSync(path.join(destino, lixo), { recursive: true, force: true });
}
mkdirSync(path.join(destino, ".next"), { recursive: true });
cpSync(path.join(raiz, ".next", "static"), path.join(destino, ".next", "static"), { recursive: true });
cpSync(path.join(raiz, "public"), path.join(destino, "public"), { recursive: true });
// Icone do atalho gerado do mesmo icone oficial embutido no sistema
// (src/lib/icone-food.ts), sem binario solto no repo: PNG para o Linux
// e ICO (PNG dentro) para o atalho do Windows.
try {
  const fonteIcone = readFileSync(path.join(raiz, "src", "lib", "icone-food.ts"), "utf8");
  const base64 = fonteIcone.match(/ICONE_FOOD_512 = "([^"]+)"/)?.[1];
  if (base64) {
    const png = Buffer.from(base64, "base64");
    writeFileSync(path.join(destino, "public", "icon.png"), png);
    writeFileSync(path.join(destino, "public", "icon.ico"), gerarIco(png));
  }
} catch { }
mkdirSync(path.join(destino, "scripts"), { recursive: true });
for (const arquivo of ["iniciar.mjs", "abrir.mjs", "descoberta.mjs", "encerrar-servidor-antigo.mjs", "atualizar-sistema.mjs", "firewall.mjs", "redefinir-senha-mestre.mjs"]) {
  cpSync(path.join(raiz, "scripts", arquivo), path.join(destino, "scripts", arquivo));
}
for (const arquivo of [
  "instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh",
  "instalar-windows.bat", "instalar-windows.ps1",
  "atualizar-windows.bat", "atualizar-windows.ps1",
  "desinstalar-windows.bat", "desinstalar-windows.ps1",
  "README.md", ".env.example", "atualizacao.json",
]) {
  cpSync(path.join(raiz, arquivo), path.join(destino, arquivo));
}
for (const executavel of ["instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh"]) {
  chmodSync(path.join(destino, executavel), 0o755);
}
const apkOrigem = ["app-garcom/dist/codariafood-garcom.apk", "app-garcom/dist/codariafood-garcom-debug.apk", "public/downloads/codariafood-garcom.apk"]
  .map((c) => path.join(raiz, c)).find((c) => existsSync(c) && statSync(c).size > 0);
if (!apkOrigem && !process.argv.includes("--sem-apk")) {
  console.error("APK do garcom nao encontrado em app-garcom/dist nem em public/downloads. Pacote sem APK quebra o QR de download no caixa, entao a geracao para aqui. Gere o APK primeiro ou use --sem-apk somente para teste interno.");
  process.exit(1);
}
let apkIncluido = false;
let versaoApkPacote = "";
if (apkOrigem) {
  mkdirSync(path.join(destino, "public", "downloads"), { recursive: true });
  cpSync(apkOrigem, path.join(destino, "public", "downloads", "codariafood-garcom.apk"));
  let versaoApk = "";
  let versionCodeApk = 0;
  try {
    const dadosVersao = JSON.parse(readFileSync(path.join(raiz, "public", "downloads", "codariafood-garcom.json"), "utf8"));
    versaoApk = String(dadosVersao?.versao || "");
    versionCodeApk = Number(dadosVersao?.version_code || 0);
  } catch { }
  if (!versaoApk || !versionCodeApk) {
    try {
      const gradle = readFileSync(path.join(raiz, "app-garcom", "android", "app", "build.gradle"), "utf8");
      if (!versaoApk) versaoApk = gradle.match(/versionName\s+"([^"]+)"/)?.[1] || "";
      if (!versionCodeApk) versionCodeApk = Number(gradle.match(/versionCode\s+(\d+)/)?.[1] || 0);
    } catch { }
  }
  if (versaoApk) writeFileSync(path.join(destino, "public", "downloads", "codariafood-garcom.json"), JSON.stringify({ versao: versaoApk, version_code: versionCodeApk }, null, 2) + "\n");
  apkIncluido = existsSync(path.join(destino, "public", "downloads", "codariafood-garcom.apk")) && statSync(path.join(destino, "public", "downloads", "codariafood-garcom.apk")).size > 0;
  versaoApkPacote = versaoApk;
  if (!apkIncluido) { console.error("APK nao entrou no pacote; geracao interrompida."); process.exit(1); }
  console.log(`APK do garcom ${versaoApk || ""} incluido no pacote: o QR do painel do dono baixa direto do caixa.`.replace("  ", " "));
} else {
  console.log("Pacote gerado sem APK (--sem-apk): somente teste interno, nunca entregar nem publicar como atualizacao.");
}
// O app nao usa otimizacao de imagem. Remover binarios nativos da plataforma
// de build evita levar Sharp/SWC de Linux para um pacote que roda no Windows.
for (const nativo of [
  path.join("node_modules", "sharp"),
  path.join("node_modules", "@img"),
  path.join("node_modules", "@next", "swc-linux-x64-gnu"),
  path.join("node_modules", "@next", "swc-linux-x64-musl"),
  path.join("node_modules", "@next", "swc-linux-arm64-gnu"),
  path.join("node_modules", "@next", "swc-linux-arm64-musl"),
  path.join("node_modules", "@next", "swc-darwin-x64"),
  path.join("node_modules", "@next", "swc-darwin-arm64"),
]) {
  rmSync(path.join(destino, nativo), { recursive: true, force: true });
}
const buildId = `${pacote.version}-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${randomBytes(4).toString("hex")}`;
// Cache do PWA carimbado por build: versao nova invalida o cache antigo na
// ativacao, sem chunk velho sobrevivendo a troca de arquivos.
const swDestino = path.join(destino, "public", "sw.js");
if (existsSync(swDestino)) writeFileSync(swDestino, readFileSync(swDestino, "utf8").replace(/codariafood-v[^\"]*/, `codariafood-${buildId}`));
writeFileSync(path.join(destino, "pacote-pronto.json"), JSON.stringify({ versao: pacote.version, build_id: buildId, gerado_em: new Date().toISOString(), apk_garcom_incluido: apkIncluido, apk_garcom_versao: versaoApkPacote }, null, 2) + "\n");
console.log(`Build do pacote: ${buildId}`);

// Folha de verificacao do pacote: sem isto o instalador diz "ja compilado"
// e o servidor morre no primeiro require. Qualquer falta para a geracao.
for (const essencial of [
  "server.js",
  "pacote-pronto.json",
  path.join("node_modules", "next", "package.json"),
  path.join("node_modules", "react", "package.json"),
  path.join("node_modules", "react-dom", "package.json"),
  path.join(".next", "static"),
  path.join("scripts", "iniciar.mjs"),
  path.join("public", "icon.png"),
  path.join("public", "icon.ico"),
  "instalar-linux.sh",
  "instalar-windows.ps1",
  path.join("public", "downloads", "codariafood-garcom.apk"),
]) {
  if (!existsSync(path.join(destino, essencial)) || ehLink(path.join(destino, essencial))) {
    console.error(`Pacote incompleto: falta ${essencial} de verdade no destino. Geracao interrompida, nada foi publicado.`);
    process.exit(1);
  }
}
console.log("Pacote conferido: server.js, node_modules/next, react e react-dom dentro do pacote (autossuficiente, sem npm install no cliente).");

for (const executavel of ["instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh"]) {
  const modo = statSync(path.join(destino, executavel)).mode;
  if ((modo & 0o111) === 0) {
    console.error(`Pacote incompleto: ${executavel} sem bit executavel no destino. Geracao interrompida, nada foi publicado.`);
    process.exit(1);
  }
}
const icoDestino = readFileSync(path.join(destino, "public", "icon.ico"));
if (icoDestino.length < 6 || icoDestino.readUInt16LE(2) !== 1 || icoDestino.readUInt16LE(4) < 7) {
  console.error("Pacote incompleto: public/icon.ico nao e ICO multi-tamanho (16 a 256). Geracao interrompida, nada foi publicado.");
  process.exit(1);
}
const arquivo = path.join(destinoBase, `${nome}.tar.gz`);
rmSync(arquivo, { force: true });
const tar = spawnSync("tar", ["-czf", arquivo, "-C", destinoBase, nome], { stdio: "inherit" });
const mb = (bytes) => (bytes / 1024 / 1024).toFixed(1).replace(".", ",");
console.log(`Pacote pronto em dist-pacote/${nome} (${mb(tamanho(destino))} MB descompactado)`);
if (tar.status === 0) {
  const lista = spawnSync("tar", ["-tzf", arquivo], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (lista.status !== 0 || !lista.stdout.includes(`${nome}/node_modules/next/package.json`)) {
    console.error("O tar.gz gerado nao contem node_modules/next/package.json: arquivo descartado, nao entregar nem publicar.");
    rmSync(arquivo, { force: true });
    process.exit(1);
  }
  const detalhe = spawnSync("tar", ["-tvzf", arquivo], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  for (const executavel of ["instalar-linux.sh", "atualizar-linux.sh", "desinstalar-linux.sh"]) {
    const linha = String(detalhe.stdout || "").split(/\r?\n/).find((l) => l.endsWith(`${nome}/${executavel}`));
    if (!linha || !/^[-d][rwx-]{2}x/.test(linha)) {
      console.error(`O tar.gz gerado leva ${executavel} sem bit executavel (${linha || "ausente"}): arquivo descartado, nao entregar nem publicar.`);
      rmSync(arquivo, { force: true });
      process.exit(1);
    }
  }
  console.log("Tar conferido: instalar/atualizar/desinstalar .sh executaveis dentro do arquivo entregue.");
  console.log(`Arquivo para entregar: dist-pacote/${nome}.tar.gz (${mb(statSync(arquivo).size)} MB)`);
}
else console.log("Nao consegui compactar com tar. Entregue a pasta do pacote compactada em zip.");
