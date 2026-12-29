import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let ok = 0;
function confere(nome, cond) { if (!cond) { console.error("FALHOU:", nome); process.exit(1); } ok++; console.log("OK", nome); }
const ler = (p) => readFileSync(path.join(raiz, p), "utf8");
confere("versao 1.0.0", JSON.parse(ler("package.json")).version === "1.0.0");
confere("icone png", existsSync(path.join(raiz, "public/icon.png")) && statSync(path.join(raiz, "public/icon.png")).size > 1000);
confere("icone ico", ler("public/icon.ico").length > 1000);
confere("linux atalho com icone png", ler("instalar-linux.sh").includes("Icon=$RAIZ/public/icon.png"));
confere("linux icone no tema", ler("instalar-linux.sh").includes("hicolor/512x512/apps/codariafood.png"));
confere("windows atalho com icone ico", ler("instalar-windows.ps1").includes("IconLocation"));
confere("windows menu iniciar", ler("instalar-windows.ps1").includes('GetFolderPath("Programs")'));
confere("garcom 1.0.8 code 9", ler("app-garcom/android/app/build.gradle").includes('versionName "1.0.8"') && ler("app-garcom/android/app/build.gradle").includes("versionCode 9"));
confere("garcom tela 1.0.8", ler("app-garcom/www/index.html").includes('versaoApp = "1.0.8"'));
confere("garcom atualiza automatico sem escanear", ler("app-garcom/www/index.html").includes("Baixando automaticamente do caixa, sem escanear nada") && ler("app-garcom/www/index.html").includes("atualizarAgora()"));
confere("apk dentro", existsSync(path.join(raiz, "public/downloads/codariafood-garcom.apk")) && statSync(path.join(raiz, "public/downloads/codariafood-garcom.apk")).size > 1000000);
confere("json apk 1.0.8", JSON.parse(ler("public/downloads/codariafood-garcom.json")).version_code === 9);
console.log(ok + " verificacoes OK");
