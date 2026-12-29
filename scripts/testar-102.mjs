import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
const raiz = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let ok=0; function confere(n,c){ if(!c){console.error("FALHOU:",n);process.exit(1);} ok++; console.log("OK",n); }
const ler=p=>readFileSync(path.join(raiz,p),"utf8");
confere("versao 1.0.2", JSON.parse(ler("package.json")).version==="1.0.2");
confere("login persiste localStorage", ler("src/app/tela.tsx").includes("localStorage.setItem(chaveSessao, dados.token)"));
confere("usuario prefill", ler("src/app/tela.tsx").includes("codariafood_usuario_login"));
confere("sessao garcom 30d", ler("src/lib/db.ts").includes("DURACAO_SESSAO_GARCOM_MS = 30"));
confere("token sempre no login", !ler("src/app/api/login/route.ts").includes('token: rota === "geral" ? undefined'));
const png=readFileSync(path.join(raiz,"public/icon.png"));
confere("icone png rgba transparente", png[25]===6);
confere("android foreground png", existsSync(path.join(raiz,"app-garcom/android/app/src/main/res/drawable-nodpi/ic_launcher_foreground.png")));
confere("android fundo transparente", ler("app-garcom/android/app/src/main/res/values/ic_launcher_background.xml").includes("#00000000"));
confere("cardapio bloco compacto igual", ler("src/app/telas/garcom.tsx").includes("height: 92"));
confere("garcom 1.1.0 code 11", ler("app-garcom/android/app/build.gradle").includes('versionName "1.1.0"') && ler("app-garcom/www/index.html").includes('versaoApp = "1.1.0"'));
confere("json apk 11", JSON.parse(ler("public/downloads/codariafood-garcom.json")).version_code===11);
confere("apk dentro", statSync(path.join(raiz,"public/downloads/codariafood-garcom.apk")).size>1000000);
console.log(ok+" verificacoes OK");
