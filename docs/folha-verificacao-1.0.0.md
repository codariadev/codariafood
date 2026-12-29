# Folha de verificação — CodariaFood 1.0.0

Data: 2026-12-29. Pacote: versão 1.0, instaladores Windows e Linux,
ícone no atalho e app do garçom atualizando sozinho pelo caixa.

## O que entrou

- Sistema **1.0.0** (build `1.0.0-20261229193055-76b8765b`).
- Instaladores no pacote completo: Windows `instalar-windows.bat`
  (dois cliques) e Linux `instalar-linux.sh`, como já eram, agora
  conferidos dentro do pacote final pela geração (a geração para se
  faltar instalador, ícone ou APK).
- Ícone do CodariaFood no atalho: `public/icon.png` (Linux, área de
  trabalho + tema hicolor) e `public/icon.ico` (Windows, área de
  trabalho + menu Iniciar), gerados do mesmo ícone oficial do sistema.
  Antes o Linux apontava para um `icon.svg` que não existia no pacote
  e o Windows não definia ícone nenhum.
- App do garçom **1.0.8 (versionCode 9)**, mesma chave de teste da
  1.0.7 (certificado conferido idêntico): ao abrir e encontrar o
  caixa, baixa a atualização automaticamente do caixa, sem escanear
  QR de novo. Limite do Android: ele pede confirmar a instalação
  (e, na primeira vez, a permissão de instalar apps). Quem está na
  1.0.7 recebe a 1.0.8 pelo caixa assim que o caixa atualizar para a
  1.0.0; endereço do caixa e dados ficam guardados.

## Verificações rodadas

- `scripts/testar-100.mjs`: 12 verificações OK (versão, ícones,
  atalhos Windows/Linux, garçom 1.0.8 e atualização automática).
- APK 1.0.8 compilado neste ambiente, `apksigner verify` OK e
  certificado SHA-256 idêntico ao da 1.0.7; `aapt2 dump badging`
  confirma versionCode 9 / versionName 1.0.8.
- Instalação limpa do `.tar.gz` final em pasta nova, sem
  `node_modules` prévio: responde 1.0.0, home 200, ícone 200,
  `/api/apk-garcom?info=1` anuncia 1.0.8 (version_code 9) e o APK
  baixa 200 do próprio caixa.
- `scripts/testar-fluxo.mjs`: 460 verificações OK contra o pacote
  final limpo (demo + rotas de teste).
- `scripts/testar-mesa-vazia-garcom-pagamento.mjs`: 52 OK.
- `scripts/testar-cozinha-espaco.mjs`: 14 OK.
  `testar-config-interna.mjs`: OK. `testar-copia-nuvem-layout.mjs`:
  9 OK. `testar-recuperacao-pos-atualizacao.mjs`: 13 OK.
  `testar-banco-novo.mjs`: OK.
- Typecheck limpo; build de produção limpo (`npm run pacote`),
  pacote autossuficiente conferido (next/react/react-dom, ícones,
  instaladores e APK dentro).

## Não provado nesta rodada

- Instalador Windows e atalho com ícone no Windows real, e a
  atualização automática no celular real: prova foi código, pacote
  limpo e APK assinado com a mesma chave. Teste final: atualizar o
  caixa para a 1.0.0, abrir o app do garçom na rede e confirmar a
  instalação da 1.0.8 sem escanear nada.
- A chave do APK continua sendo a de teste; a definitiva de produção
  ainda precisa ser gerada e guardada antes de vender (trocar a chave
  exige desinstalar o app de teste uma vez).
