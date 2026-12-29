# Folha de verificação — CodariaFood 1.0.2

Data: 2026-12-29. Pacote: login do garçom que não permanecia, ícone
Android de teste, bloco do cardápio fora de tamanho e ícone desktop
com fundo branco.

## O que entrou

- Sistema **1.0.2** (build `1.0.2-20261229195943-6a809263`).
- Login do garçom guardado no aparelho: token da sessão em
  `localStorage` (cookie do WebView não sobrevivia ao fechar o app),
  sessão do garçom de 30 dias com renovação deslizante, usuário
  preenchido ao voltar. Sair desloga e limpa o token, mantendo só o
  usuário. Senha nunca é guardada.
- Ícone do sistema com fundo transparente: PNG/ICO do atalho desktop
  regenerados sem cantos brancos; Android com ícone adaptativo do
  sistema (vetor C + cloche, fundo transparente) e mipmaps legados.
- Cardápio do garçom: blocos compactos, altura igual (92px), grade
  mais densa no celular.
- App do garçom **1.1.0 (versionCode 11)**, mesma chave de teste
  (certificado SHA-256 idêntico ao da 1.0.9): quem está na 1.0.9
  recebe pelo caixa ao atualizar para a 1.0.2, sem escanear — teste
  da atualização automática no aparelho do Lucas. Gradle continua
  sem subir neste ambiente (daemon morto pelo sandbox); APK
  remontado do 1.0.9 com `index.html` novo, ícone vetorial compilado
  com aapt2, fundo transparente, versão 11/1.1.0, zipalign e
  assinatura da mesma chave. Código nativo é o mesmo.

## Verificações rodadas

- `scripts/testar-102.mjs`: 12 verificações OK.
- Instalação limpa do `.tar.gz` final em pasta nova: responde
  1.0.2, home 200, ícone 200, `/api/apk-garcom?info=1` anuncia
  1.1.0 (version_code 11) com SHA-256 do APK servido.
- Login garçom no pacote limpo: token retornado, expiração de
  30 dias, `/api/estado` com Bearer 200 sem cookie.
- `testar-fluxo.mjs`: 460 OK. `testar-mesa-vazia-garcom-pagamento.mjs`:
  52 OK (servidor limpo). `testar-cozinha-espaco.mjs`: 14 OK.
  `testar-config-interna.mjs`: 53 OK. `testar-copia-nuvem-layout.mjs`:
  9 OK. `testar-recuperacao-pos-atualizacao.mjs`: 13 OK.
  `testar-banco-novo.mjs`: OK.
- Typecheck limpo; build/pacote limpo e autossuficiente.
- APK: `apksigner verify` OK, mesmo certificado; `aapt dump
  badging` 11/1.1.0; fundo do ícone `0x00000000` nos recursos.

## Não provado nesta rodada

- Atualização automática e ícone no celular real, login após fechar
  o app no aparelho: prova foi código, pacote limpo e APK assinado.
  Teste final do Lucas: atualizar o caixa, abrir o app (deve baixar
  a 1.1.0 sozinho), conferir ícone, logar, fechar e reabrir sem
  digitar de novo.
- Chave do APK continua a de teste; definitiva antes de vender.
