# App do garçom (Android)

App leve do garçom, fora da Play Store. Na primeira abertura ele pede o endereço do computador do caixa na rede do restaurante, por exemplo `192.168.0.10:3100`, confere se o caixa responde e guarda o endereço. Depois abre o CodariaFood do caixa dentro do app, com a mesma fila offline do sistema: pedido sem conexão fica guardado no aparelho e sincroniza quando a rede voltar.

Permissões pedidas: internet, para falar com o caixa, e notificações, para avisar com som quando o pedido fica pronto mesmo com o app minimizado. Nada além disso.

## Gerar o APK

Precisa de Node 22 ou mais novo, JDK 21 e Android SDK (o Android Studio instala os dois últimos). Defina `ANDROID_HOME` apontando para o SDK.

```bash
cd app-garcom
npm install
npm run apk-debug
```

O APK de teste sai em `app-garcom/dist/codariafood-garcom-debug.apk`. No Windows os mesmos comandos funcionam no PowerShell ou Prompt.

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
