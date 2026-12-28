import { spawnSync } from "node:child_process";
import { existsSync, copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tipo = process.argv[2] === "release" ? "release" : "debug";
const windows = process.platform === "win32";
function rodar(comando, args, pasta = raiz) {
  const r = spawnSync(comando, args, { cwd: pasta, stdio: "inherit", shell: windows });
  if (r.status !== 0) process.exit(r.status || 1);
}
if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT) {
  console.error("Android SDK não encontrado. Instale JDK 21 + command-line tools e defina ANDROID_HOME: passo a passo em app-garcom/README.md, sem Android Studio.");
  process.exit(1);
}
if (tipo === "release" && !existsSync(path.join(raiz, "android", "keystore.properties"))) {
  console.error("Falta android/keystore.properties com a chave de assinatura. Veja app-garcom/README.md. Nunca envie a chave para o Git.");
  process.exit(1);
}
rodar(windows ? "npx.cmd" : "npx", ["cap", "sync", "android"]);
rodar(windows ? "gradlew.bat" : "./gradlew", [tipo === "release" ? "assembleRelease" : "assembleDebug"], path.join(raiz, "android"));
const origem = path.join(raiz, "android", "app", "build", "outputs", "apk", tipo, `app-${tipo}.apk`);
const destinoPasta = path.join(raiz, "dist");
mkdirSync(destinoPasta, { recursive: true });
const destino = path.join(destinoPasta, tipo === "release" ? "codariafood-garcom.apk" : "codariafood-garcom-debug.apk");
copyFileSync(origem, destino);
console.log(`APK pronto em ${destino}`);
