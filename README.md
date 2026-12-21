# CodariaFood

Sistema local para restaurante e padaria, feito para rodar no computador do caixa e funcionar na rede do estabelecimento sem internet.

## Fatias 1 e 2 entregues

- Servidor local na porta 3100, acessível pelo caixa e por outros aparelhos da rede local.
- Banco SQLite local em `data/codariafood.db`, criado automaticamente com dados de exemplo.
- Login individual por PIN, com registro de quem fez cada ação.
- Papéis: dono, recepcionista, cozinha e garçom, com permissões conferidas no servidor.
- Dono configura mesas internas e externas, numeração por área, cardápio, pessoas, pagamento, repasse, cooldown, avisos e impressora.
- Garçom vê primeiro só as mesas abertas no próprio login; abrir mesa fica em caminho separado, com botões grandes. Ao tocar numa mesa aberta, abre um modal sobreposto em tela cheia com pedidos atuais, cardápio por categoria, adicionais, retiradas, quantidade e confirmação, sem rolar a página.
- Canal local de atualização em tempo real por conexão persistente, base da notificação sem FCM.
- Visual na mesma pegada do codaria-saas: Poppins, fundo escuro azulado, cards arredondados, lilás de marca e selos de estado.
- Pedidos ponta a ponta: garçom monta o pedido na mesa dele com adicionais, retiradas e observação, exclui item antes de confirmar e envia para a cozinha.
- PDV com grade de mesas por área e input dinâmico: digitar o número da mesa em qualquer tecla numérica e Enter abre a mesa na tela.
- Cozinha não vê mesas nem áreas, nem no servidor. Tela dividida: cerca de 3/4 para os pedidos em preparação, vários ao mesmo tempo em grade grande e legível com o selecionado em maior destaque, e 1/4 para a fila aguardando preparo. Input dinâmico pelo número do pedido inicia o preparo e, repetido, finaliza.
- Controle de tempo nos quatro marcos, com responsável: pedido feito, início do preparo, finalização e entrega.
- Pedido pronto avisa garçom e/ou PDV conforme configuração, com som e notificação local, sem FCM.
- Fluxo da mesa: aberta → checkout → aguardando limpeza → livre. O botão é “Checkout”, não liberar direto. Pagamento no caixa: só dono/recepção fazem checkout e a mesa vai para limpeza. Pagamento na mesa com fechamento do garçom ativado: garçom da mesa faz checkout, o caixa confirma ao receber comanda/dinheiro e só então a mesa aguarda limpeza. Mesa em checkout ou limpeza não abre nova comanda nem recebe pedido; grade mostra checkout em laranja e limpeza em amarelo. “Mesa limpa / Liberar” fica para garçom da mesa, recepção ou dono, com registro de quem fez checkout, quem confirmou e quem liberou após a limpeza, com horários. Mesa com pedido ainda não entregue não fecha checkout.

## Pacote pronto para o cliente

O cliente nao compila nada. Quem gera o pacote e a Codaria, numa maquina de desenvolvimento:

```
npm install
npm run pacote
```

Isso compila o sistema e monta `dist-pacote/codariafood-VERSAO` com o sistema ja pronto, arquivos publicos, instaladores dos dois sistemas e um arquivo compactado `dist-pacote/codariafood-VERSAO.tar.gz` para entregar. Tamanho aproximado: confira a saida do comando, que mostra o tamanho descompactado e o do arquivo compactado.

Para entregar: envie o arquivo compactado, o cliente descompacta numa pasta e roda o instalador do sistema dele (`instalar-linux.sh` ou dois cliques em `instalar-windows.bat`). Como o pacote ja vem compilado, o instalador nao baixa dependencias nem compila: so confere o Node.js 22 ou mais novo, ativa o inicio automatico e cria o atalho. Funciona igual em Linux e Windows, inclusive em computador fraco.

Para atualizar um cliente: envie o pacote novo, descompacte em outra pasta e rode o atualizador da pasta instalada apontando para a pasta nova:

- Linux: `./atualizar-linux.sh /caminho/da/pasta-nova`
- Windows: `powershell -ExecutionPolicy Bypass -File .\atualizar-windows.ps1 -Novo C:\caminho\da\pasta-nova`

O atualizador copia os arquivos novos por cima e reinicia o sistema. A pasta `data`, com o banco e os backups, nunca e tocada.

Quem baixa o codigo-fonte continua instalando do jeito antigo: o instalador percebe que nao e o pacote pronto e baixa as dependencias e compila na hora.

## Instalar no computador do caixa

O CodariaFood roda no computador do caixa, em Linux ou Windows, e funciona na rede do estabelecimento sem internet. O computador continua livre para uso normal: nada fica travado.

### Linux

Na pasta do CodariaFood, rode:

```bash
./instalar-linux.sh
```

O instalador confere o Node.js 22 ou mais novo (tenta instalar se faltar), prepara o sistema, ativa o início automático ao ligar o computador e cria o atalho CodariaFood na área de trabalho e no menu, abrindo em tela cheia.

Para atualizar sem perder dados: `./atualizar-linux.sh`
Para remover o início automático e os atalhos, sem apagar dados: `./desinstalar-linux.sh`

### Windows

Dê dois cliques em `instalar-windows.bat`. Se preferir pelo PowerShell, na pasta do CodariaFood:

```powershell
powershell -ExecutionPolicy Bypass -File .\instalar-windows.ps1
```

O instalador confere o Node.js 22 ou mais novo (tenta instalar pelo winget se faltar), prepara o sistema, cria a tarefa agendada CodariaFood para subir ao entrar no Windows e o atalho na área de trabalho, abrindo em tela cheia.

Para atualizar sem perder dados: dois cliques em `atualizar-windows.bat`
Para remover o início automático e o atalho, sem apagar dados: dois cliques em `desinstalar-windows.bat`

### Acessar

- No caixa: `http://localhost:3100`
- Nos outros aparelhos da mesma rede (garçom, cozinha, celular): `http://IP-DO-CAIXA:3100`
- Para descobrir o IP do caixa: no Linux, `hostname -I`; no Windows, `ipconfig` e procure o endereço IPv4.
- Se outro aparelho não abrir, confira se estão no mesmo Wi-Fi e libere a porta 3100 no firewall do caixa.

### Primeiro uso

Primeiro acesso pelo PIN rápido: dono `1000`. Ao entrar, o sistema mostra o primeiro uso guiado: nome do estabelecimento, mesas, primeiros itens do cardápio e usuário e senha do dono. Dá para pular e voltar depois em Configurações, Primeiro uso guiado.

PINs de fábrica da equipe: recepção `2000`, cozinha `3000`, garçom 1 `4001`, garçom 2 `4002`. Troque em Equipe.

### Atualizar sem perder dados

Use o atualizador do seu sistema (`atualizar-linux.sh` ou `atualizar-windows.bat`). Ele baixa a versão nova, prepara e reinicia o sistema. A pasta `data`, com o banco e os backups, nunca é apagada na atualização. Se atualizar na mão, copie os arquivos novos por cima mantendo a pasta `data`, rode `npm install` e `npm run build`, e reinicie.

### Backup automático

Todo dia o sistema guarda sozinho uma cópia dos dados em `data/backups`, mantendo os últimos 14 dias. O dono pode mudar a pasta, o prazo e desligar em Configurações, Backup automático. Pasta em outro disco ou pendrive protege mais.

### Rodar na mão, sem instalador

Requer Node.js 22 ou mais novo. Linux e Windows, no terminal dentro da pasta do CodariaFood:

```
npm install
npm run build
npm run iniciar
```

## Testar o fluxo

Com o servidor rodando em outro terminal:

```
npm test
```

O teste entra como dono, confere áreas, mesas e cardápio, altera configurações, cria e exclui item, prova que garçom não altera configuração, que garçom não faz checkout no modo caixa nem na mesa de outro, que mesa em limpeza não abre nem recebe pedido e só libera após limpeza com registro, que cozinha não abre mesa e não recebe mesas nem áreas, e roda o pedido completo: lançar com adicional e retirada, bloquear checkout com pedido pendente, iniciar preparo, finalizar, entregar, conferir os quatro marcos, checkout do garçom no modo mesa, confirmação do caixa, aguardando limpeza e liberação final.

## Restaurar um backup

Pare o sistema, copie o arquivo de backup escolhido por cima de `data/codariafood.db` e abra de novo. Esse arquivo guarda usuários, mesas, cardápio, configurações e registros.

## Próximas fatias

Forma de pagamento no checkout e divisão de conta; app Android do garçom; relatório de tempo e cálculo de repasse com cooldown; impressora; endurecimento de operação. Cobrança do restaurante para a Codaria segue pela aba Cobranças do CRM, igual ao SaaS, com filial extra como mensalidade extra. Certificado NFC-e futuro fica no banco dedicado do cliente, nunca no banco central.

## URLs por papel só para construção e teste

Temporárias, desligadas por padrão. Em produção, sem a variável abaixo, `/dono`, `/pdv`, `/cozinha` e `/garcom` respondem 404 e o login normal pela raiz continua igual.

Para ligar no teste:

No Linux:

```bash
CODARIAFOOD_ROTAS_TESTE=1 npm run iniciar
```

No Windows (PowerShell):

```powershell
$env:CODARIAFOOD_ROTAS_TESTE="1"; npm run iniciar
```

Com a flag ligada, a raiz mostra atalhos e cada URL abre em aba própria do mesmo navegador, com sessão isolada por aba, sem derrubar as outras:

- `http://localhost:3100/dono` — PIN `1000`
- `http://localhost:3100/pdv` — PIN `2000` (recepção; dono também entra)
- `http://localhost:3100/cozinha` — PIN `3000`
- `http://localhost:3100/garcom` — PIN `4001` ou `4002`; abrir a URL em duas abas permite testar garçom 1 e garçom 2 ao mesmo tempo

PIN de outro papel é recusado na tela errada e as permissões continuam conferidas no servidor. Para desligar, pare o servidor e suba de novo sem `CODARIAFOOD_ROTAS_TESTE=1` ou com `CODARIAFOOD_ROTAS_TESTE=0`.

## App do garçom e cozinha

O garçom usa app Android próprio, fora da Play Store, para o aviso sonoro de pedido pronto funcionar mesmo com o app minimizado. O projeto fica em `app-garcom/` e o passo a passo de gerar e assinar o APK, sempre com a mesma chave, está em `app-garcom/README.md`. Depois de subir o arquivo para o armazenamento escolhido, cole o endereço em Configurações → App do garçom e cozinha, no painel do dono, ou defina `CODARIAFOOD_APK_URL` no ambiente antes da primeira subida. O QR de download aparece nesse mesmo modal.

A cozinha usa o próprio sistema instalável pelo navegador: abra o endereço do caixa no tablet ou monitor, toque em instalar o app ou adicionar à tela inicial e entre com o PIN da cozinha. Se a cozinha for um monitor secundário do próprio computador do caixa, não precisa de PIN: na Operação, o botão Abrir cozinha abre a tela da cozinha em outra janela já autorizada por quem está no caixa, só com permissão de ver a fila, preparar e finalizar. Fechar a janela encerra esse acesso.
