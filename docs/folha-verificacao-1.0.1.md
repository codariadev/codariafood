# Folha de verificação — CodariaFood 1.0.1

Data: 2026-12-29. Pacote: correção da atualização do app do garçom
(`w.Capacitor.nativePromise is not a function` ao tentar atualizar
para a 1.0.8 no aparelho do Lucas).

## O que entrou

- Sistema **1.0.1** (build `1.0.1-20261229194644-7c647ca7`).
- App do garçom **1.0.9 (versionCode 10)**, mesma chave de teste da
  1.0.8 (certificado SHA-256 conferido idêntico): a tela não depende
  mais do proxy `Capacitor.Plugins`, que exigia
  `window.Capacitor.nativePromise` injetado. Nova função
  `chamarPlugin` espera até 3s a ponte oficial e, se ela não vier,
  fala direto com a ponte nativa do Android
  (`androidBridge.postMessage` + `Capacitor.fromNative`). Vale para a
  atualização (`AtualizadorApk.baixarEInstalar`) e para a descoberta
  automática (`DescobertaCaixa.procurar`), que tinha o mesmo risco.
- Quem está preso no erro instala a 1.0.9 uma vez pelo QR do painel
  do dono, por cima, sem desinstalar e sem perder endereço/dados: o
  código quebrado está no app já instalado e nenhum pacote do caixa
  corrige ele à distância. Da 1.0.9 em diante a atualização pelo
  caixa não depende mais dessa ponte.

## Verificações rodadas

- `scripts/testar-101.mjs`: 13 verificações OK (versão, ícones,
  atalhos, garçom 1.0.9 e sem depender de `nativePromise`).
- APK 1.0.9: `apksigner verify` OK, certificado SHA-256 idêntico ao
  da 1.0.8; `aapt2 dump badging` confirma versionCode 10 /
  versionName 1.0.9; `index.html` novo dentro do APK com
  `chamarPlugin`. O Gradle não subiu nesta rodada (daemon não
  respondia ao cliente), então o APK foi reempacotado do 1.0.8
  trocando só `assets/public/index.html` e a versão no manifesto,
  com zipalign e assinatura da mesma chave — o código nativo é o
  mesmo da 1.0.8, a correção é só na tela.
- Instalação limpa do `.tar.gz` final em pasta nova, sem
  `node_modules` prévio: responde 1.0.1, home 200, ícone 200,
  `/api/apk-garcom?info=1` anuncia 1.0.9 (version_code 10) e o APK
  baixa 200 do próprio caixa.
- `scripts/testar-fluxo.mjs`: 460 verificações OK contra o pacote
  final limpo (demo + rotas de teste).
- `scripts/testar-mesa-vazia-garcom-pagamento.mjs`: 52 OK.
  `scripts/testar-cozinha-espaco.mjs`: 14 OK.
  `testar-config-interna.mjs`: 53 OK.
  `testar-copia-nuvem-layout.mjs`: 9 OK.
  `testar-recuperacao-pos-atualizacao.mjs`: 13 OK.
  `testar-banco-novo.mjs`: 11 OK.
- Typecheck limpo; build de produção limpo (`npm run pacote`),
  pacote autossuficiente conferido (next/react/react-dom, ícones,
  instaladores e APK 1.0.9 dentro).

## Não provado nesta rodada

- A atualização no celular real de quem está no erro: prova foi
  código, pacote limpo e APK assinado com a mesma chave. Teste
  final: instalar a 1.0.9 pelo QR por cima da 1.0.8 e confirmar
  que abre, acha o caixa e não mostra mais o erro.
- A chave do APK continua sendo a de teste; a definitiva de
  produção ainda precisa ser gerada e guardada antes de vender
  (trocar a chave exige desinstalar o app de teste uma vez).
