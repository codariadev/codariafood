# App do garçom (Android)

App leve do garçom, fora da Play Store. Na primeira abertura ele pede o endereço do computador do caixa na rede do restaurante, por exemplo `192.168.0.10:3100`, confere se o caixa responde e guarda o endereço. Depois abre o CodariaFood do caixa dentro do app, com a mesma fila offline do sistema: pedido sem conexão fica guardado no aparelho e sincroniza quando a rede voltar.

Permissões pedidas: internet, para falar com o caixa, e notificações, para avisar com som quando o pedido fica pronto mesmo com o app minimizado. Nada além disso.

## Gerar o APK no VS Code, sem Android Studio

Só precisa de JDK 21 e das command-line tools do Android SDK. O Gradle vem pelo wrapper do repo (`gradlew`), não instala nada além disso. A primeira build baixa Gradle e dependências, então precisa de internet uma vez; depois funciona offline. Os comandos abaixo são para colar no terminal integrado do VS Code.

### Pop!_OS / Ubuntu

Instalar JDK 21 e o SDK, uma vez só:

```bash
sudo apt update && sudo apt install -y openjdk-21-jdk-headless unzip curl
mkdir -p ~/Android/sdk/cmdline-tools
curl -o /tmp/cmdtools.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
unzip -q /tmp/cmdtools.zip -d ~/Android/sdk/cmdline-tools
mv ~/Android/sdk/cmdline-tools/cmdline-tools ~/Android/sdk/cmdline-tools/latest
export ANDROID_HOME=$HOME/Android/sdk
export PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH
yes | sdkmanager --licenses
sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0"
echo 'export ANDROID_HOME=$HOME/Android/sdk' >> ~/.bashrc
echo 'export PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH' >> ~/.bashrc
```

Se faltar o `gradle-wrapper.jar` (arquivo binário que nem sempre vai para o Git), baixe uma vez só:

```bash
curl -o ~/Documents/codariafood/app-garcom/android/gradle/wrapper/gradle-wrapper.jar https://raw.githubusercontent.com/gradle/gradle/v8.11.1/gradle/wrapper/gradle-wrapper.jar
```

Gerar o APK de teste, a cada build:

```bash
cd ~/Documents/codariafood/app-garcom
npm install
npm run apk-debug
```

O APK sai em `app-garcom/dist/codariafood-garcom-debug.apk`. Sem Node, direto pelo Gradle: `cd ~/Documents/codariafood/app-garcom/android && ./gradlew assembleDebug`, e o APK sai em `app/build/outputs/apk/debug/app-debug.apk`.

### Windows (PowerShell)

Instalar JDK 21 e o SDK, uma vez só:

```powershell
winget install Microsoft.OpenJDK.21
New-Item -ItemType Directory -Force "$env:USERPROFILE\Android\sdk\cmdline-tools" | Out-Null
Invoke-WebRequest https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip -OutFile "$env:TEMP\cmdtools.zip"
Expand-Archive "$env:TEMP\cmdtools.zip" -DestinationPath "$env:USERPROFILE\Android\sdk\cmdline-tools" -Force
Move-Item "$env:USERPROFILE\Android\sdk\cmdline-tools\cmdline-tools" "$env:USERPROFILE\Android\sdk\cmdline-tools\latest"
$env:ANDROID_HOME = "$env:USERPROFILE\Android\sdk"
$env:Path = "$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:ANDROID_HOME\platform-tools;$env:Path"
1..10 | ForEach-Object { "y" } | sdkmanager.bat --licenses
sdkmanager.bat "platform-tools" "platforms;android-35" "build-tools;35.0.0"
[Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:USERPROFILE\Android\sdk", "User")
```

Feche e reabra o VS Code depois disso, para o terminal enxergar o `ANDROID_HOME`. Se faltar o `gradle-wrapper.jar`, baixe uma vez só: `Invoke-WebRequest https://raw.githubusercontent.com/gradle/gradle/v8.11.1/gradle/wrapper/gradle-wrapper.jar -OutFile "$env:USERPROFILE\Documents\codariafood\app-garcom\android\gradle\wrapper\gradle-wrapper.jar"`. Gerar o APK de teste, a cada build:

```powershell
cd $env:USERPROFILE\Documents\codariafood\app-garcom
npm install
npm run apk-debug
```

Sem Node, direto pelo Gradle: `cd $env:USERPROFILE\Documents\codariafood\app-garcom\android; .\gradlew.bat assembleDebug`.

### Instalar e testar no celular físico, sem emulador

1. No celular: Configurações → Sobre o telefone → toque 7 vezes em "Número da versão" para liberar Opções do desenvolvedor; depois Configurações → Sistema → Opções do desenvolvedor → ligue "Depuração USB".
2. Conecte o celular por USB e aceite o aviso "Permitir depuração USB" na tela dele.
3. No terminal:

```bash
adb devices
adb install -r ~/Documents/codariafood/app-garcom/dist/codariafood-garcom-debug.apk
```

No Windows, troque o caminho por `$env:USERPROFILE\Documents\codariafood\app-garcom\dist\codariafood-garcom-debug.apk`. O `-r` instala por cima mantendo o endereço do caixa guardado.

Se o app fechar sozinho, capture o erro assim: rode `adb logcat -c`, abra o app no celular, depois `adb logcat -d | grep -A 30 "FATAL EXCEPTION"` (no PowerShell: `adb logcat -d | Select-String -Context 0,30 "FATAL EXCEPTION"`). É esse trecho que mostra a causa do crash.

## Assinatura, sempre a mesma chave

Para o Android aceitar atualização por cima e não estranhar o app, toda versão precisa ser assinada com a mesma chave. Crie a chave uma única vez e guarde o arquivo e as senhas fora do Git, com cópia de segurança: se perder, não dá para atualizar o app instalado, só desinstalar e instalar de novo.

```bash
keytool -genkeypair -v -keystore codariafood-garcom.keystore -alias codariafood -keyalg RSA -keysize 2048 -validity 10000
```

Crie `app-garcom/android/keystore.properties` (esse arquivo está no `.gitignore`, nunca envie para o Git):

```properties
storeFile=/caminho/para/codariafood-garcom.keystore
storePassword=SENHA_DA_CHAVE
keyAlias=codariafood
keyPassword=SENHA_DA_CHAVE
```

Depois:

```bash
npm run apk-release
```

O APK final sai em `app-garcom/dist/codariafood-garcom.apk`. Suba esse arquivo para o armazenamento escolhido e cole o endereço dele em Configurações → App do garçom e cozinha, no painel do dono. O QR de download passa a apontar para ele.

## Atualizar o app

Suba a versão em `android/app/build.gradle` (`versionCode` e `versionName`), gere o APK release com a mesma chave, troque o arquivo no armazenamento e avise a equipe para baixar de novo pelo QR. A instalação por cima mantém o endereço do caixa guardado.
