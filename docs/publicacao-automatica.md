# Publicação automática de atualização pelo GitHub

Igual ao deploy da Vercel: publicou a versão no GitHub, todo caixa instalado enxerga e atualiza sozinho. Ninguém baixa zip nem executa instalador para atualizar.

## Como funciona

1. Uma tag `vX.Y.Z` (ou o disparo manual do workflow) dispara o GitHub Actions.
2. O Actions compila o APK do garçom com a chave definitiva, compila o pacote completo, calcula o SHA-256 e publica o pacote como asset da release `vX.Y.Z`.
3. O Actions atualiza `atualizacao.json` na `main` apontando para o asset da release.
4. Cada Food instalado lê o manifesto público em `https://raw.githubusercontent.com/codariadev/codariafood/main/atualizacao.json`, baixa e confere o pacote em segundo plano e aplica na próxima abertura, antes de operar. Nunca no meio do serviço com mesa ou pedido aberto. Se falhar, volta sozinho para a versão anterior e tenta de novo na abertura seguinte. O dono só vê aviso simples de que atualizou ou de que tentará de novo; o botão **Atualizar agora** continua existindo para antecipar fora do serviço.

A troca é do conjunto inteiro de arquivos do sistema, com journal em `.atualizacao/journal.json` registrando cada fase: o pacote novo é validado completo antes de encerrar qualquer servidor, a versão antiga sai inteira para `.atualizacao/anterior-<data>` (nunca apagada automaticamente) e a nova entra no lugar. Arquivo obsoleto da versão antiga não fica para trás nem gera conflito. Só a pasta `data`, o `.env.local` e a `.atualizacao` do cliente ficam fora da troca. Se cair a energia no meio, a próxima abertura lê o journal, detecta a raiz parcial e restaura a anterior antes de operar.

## Publicar uma versão nova em um passo

1. Ajuste a versão no `package.json` (ex.: `0.3.2`), commite e faça merge na `main`.
2. Crie a tag da mesma versão e envie:

```bash
git tag v0.3.2
git push origin v0.3.2
```

Pronto. O resto é o Actions. Para acompanhar: aba **Actions** do repositório, workflow **Publicar atualização do CodariaFood**.

Alternativa sem tag: aba **Actions** → **Publicar atualização do CodariaFood** → **Run workflow** → informe a versão igual à do `package.json` e as notas → **Run workflow**.

## Liberar uma vez nas configurações do GitHub

Sem estes passos o workflow não roda nem publica. É uma vez só.

### 1. Permitir que o Actions escreva no repositório

1. Abra `https://github.com/codariadev/codariafood/settings/actions`
2. Em **Workflow permissions**, marque **Read and write permissions**.
3. Clique em **Save**.

### 2. Criar a chave definitiva do APK e cadastrar os segredos

A chave assina o app do garçom para sempre: APK novo só instala por cima do atual se a assinatura for a mesma. Guarde o arquivo e as senhas fora do GitHub também; perder a chave significa desinstalar o app em todo cliente.

No seu computador, uma vez só:

```bash
keytool -genkeypair -v -keystore codariafood-release.keystore -alias codariafood -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 codariafood-release.keystore > codariafood-release.keystore.b64
```

No Windows, o `base64` vira: `certutil -encode codariafood-release.keystore codariafood-release.keystore.b64` e apague as linhas `-----BEGIN CERTIFICATE-----` e `-----END CERTIFICATE-----` do arquivo gerado.

Depois cadastre os segredos:

1. Abra `https://github.com/codariadev/codariafood/settings/secrets/actions`
2. Clique em **New repository secret** e crie, um de cada vez:
   - `CODARIAFOOD_KEYSTORE_BASE64` — conteúdo do arquivo `.b64`
   - `CODARIAFOOD_KEYSTORE_SENHA` — senha da keystore que você definiu no `keytool`
   - `CODARIAFOOD_CHAVE_ALIAS` — `codariafood`
   - `CODARIAFOOD_CHAVE_SENHA` — senha da chave que você definiu no `keytool`

### 3. Permitir o app conectado a mexer em workflows (só se quiser que a Sol suba workflow)

1. Abra `https://github.com/settings/installations`
2. Clique em **Configure** no app do Muse.
3. Confira se o repositório `codariafood` está selecionado e aceite as permissões novas se o GitHub pedir revisão.

Se o GitHub não oferecer permissão de workflows para o app, o workflow já pronto na branch entra pelo merge normal feito por você; depois de mergeado, ele roda sozinho a cada tag, sem precisar do app.

## Rollback

- No caixa: se a versão nova não subir ou não confirmar o health na abertura, o sistema volta sozinho para a anterior guardada em `.atualizacao/anterior-<data>`, guardando o código que falhou em `.atualizacao/falhou-<data>`, sem apagar dados, e tenta de novo na próxima abertura (até 3 tentativas; depois desiste daquela versão e segue operando).
- Na publicação: para segurar uma versão ruim, edite `atualizacao.json` na `main` de volta para a versão anterior (URL e SHA-256 da release dela). Os caixas param de oferecer a versão ruim; quem já atualizou e está operando não é rebaixado automaticamente.

## Link temporário da 0.3.1

A primeira atualização (0.3.1) foi publicada num link temporário que expira em **30/12/2026 às 18h46 (Brasília)**. Antes de expirar, publique a próxima versão por este pipeline (tag + Actions) para o manifesto passar a apontar para o asset permanente da release. Se expirar antes, os caixas só deixam de enxergar atualização nova até a próxima publicação; a operação não para.
