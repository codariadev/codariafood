# CodariaFood 1.0.3

Versão 1.0: instaladores Windows (`instalar-windows.bat`) e Linux (`instalar-linux.sh`) no pacote completo, atalho na área de trabalho (e menu Iniciar no Windows) com o ícone do CodariaFood, e app do garçom 1.1.0 que baixa a atualização automaticamente do caixa ao abrir, sem escanear QR de novo (o Android só pede confirmar a instalação). Quem já está na 1.0.9 recebe a 1.1.0 pelo próprio caixa quando ele atualizar para a 1.0.2, sem escanear nada — é o teste da atualização automática no aparelho. Login do garçom fica guardado no aparelho por 30 dias (fechar e abrir o app não pede usuário/senha de novo; Sair desloga e mantém só o usuário preenchido). Ícone do sistema com fundo transparente no atalho desktop e no Android. Blocos do cardápio do garçom compactos e com altura igual. Na lista de cobranças da assinatura, mensalidade com assinatura ativa mostra só o valor, sem o selo "Sem pagar de novo".

Sistema local para restaurante e padaria, feito para rodar no computador do caixa e funcionar na rede do estabelecimento sem internet.

## Fatias 1 e 2 entregues

- Servidor local na porta 3100, acessível pelo caixa e por outros aparelhos da rede local.
- Banco SQLite local em `data/codariafood.db`, criado automaticamente. Em produção ele nasce zerado: mesas livres como estrutura, sem mesa aberta, entrega, pedido, cardápio ou equipe de exemplo. Dados de exemplo só no modo demo.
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

Para atualizar um cliente: envie o pacote novo, descompacte em outra pasta e rode o atualizador **de dentro da pasta nova**:

- Linux: `./atualizar-linux.sh`
- Windows: dois cliques em `atualizar-windows.bat` (como administrador, se o Windows pedir)

O atualizador localiza a pasta já instalada e **primeiro valida o pacote novo completo e a identidade da pasta de destino, com o servidor antigo ainda no ar** — pacote incompleto ou pasta errada não encerra nem altera nada. Só depois ele prepara uma cópia validada, encerra forçadamente o servidor antigo desta pasta, guarda a versão anterior em `.atualizacao/anterior-manual-<data>` (nunca apagada automaticamente), troca os arquivos preservando `data`, `.env.local` e `.atualizacao`, registra o início automático, sobe o servidor e confere se o build novo responde em `http://localhost:3100`. Se o build novo não confirmar, ele volta sozinho para a versão anterior, sobe ela de novo e guarda o código que falhou em `.atualizacao/falhou-manual-<data>`. A pasta `data`, com o banco e os backups, nunca é tocada. Os scripts `.sh` do pacote vão executáveis, conferidos dentro do arquivo entregue.

Quem baixa o codigo-fonte continua instalando do jeito antigo: o instalador percebe que nao e o pacote pronto e baixa as dependencias e compila na hora.

## Instalar no computador do caixa

O CodariaFood roda no computador do caixa, em Linux ou Windows, e funciona na rede do estabelecimento sem internet. O computador continua livre para uso normal: nada fica travado.

### Linux

Na pasta do CodariaFood, rode:

```bash
./instalar-linux.sh
```

O instalador primeiro valida o pacote completo e confere o Node.js 22 ou mais novo (tenta instalar se faltar), com o servidor antigo ainda no ar; pacote incompleto ou sem Node não derruba o caixa. Só então encerra o servidor antigo desta pasta, libera 3100/TCP e 3101/UDP **só para as faixas da rede local** se houver firewall ativo (ufw ou firewalld; se pedir senha e não der para liberar, ele avisa e mostra o comando, nunca diz que liberou sem liberar), ativa o início automático ao ligar o computador, confere o build novo respondendo e cria o atalho CodariaFood na área de trabalho localizada do sistema e no menu, abrindo direto em `http://localhost:3100` em tela cheia. Caminho de pasta com espaço ou acento funciona no serviço e nos atalhos. Para sair da tela cheia, aperte **Esc**.

Para atualizar sem perder dados: descompacte o pacote novo em outra pasta e rode `./atualizar-linux.sh` de dentro dela. Ele localiza a instalação atual e preserva a pasta `data`.
Para remover o início automático, os atalhos, o ícone, as regras de firewall e parar o servidor desta pasta, sem apagar dados nem a pasta do sistema: `./desinstalar-linux.sh`

### Windows

Dê dois cliques em `instalar-windows.bat`. Se preferir pelo PowerShell, na pasta do CodariaFood:

```powershell
powershell -ExecutionPolicy Bypass -File .\instalar-windows.ps1
```

O instalador primeiro valida o pacote completo e confere o Node.js 22 ou mais novo (tenta instalar pelo winget se faltar), com o servidor antigo ainda no ar; só então encerra o servidor antigo desta pasta, tenta liberar no firewall as portas 3100/TCP (sistema) e 3101/UDP (descoberta automática do caixa pelo app do garçom) **só para a rede local** (`RemoteAddress LocalSubnet`) nos perfis Domain, Private e Public — o Public entra porque rede de restaurante costuma ficar marcada como pública no Windows, e só no Private o celular não alcança o caixa, mas a origem continua restrita à sub-rede local —, cria a tarefa agendada CodariaFood para subir ao entrar no Windows (com reinício automático se o lançador cair), confere o build novo respondendo e cria o atalho na área de trabalho com ícone multi-tamanho. Caminho com acento funciona: o lançador oculto é gravado em UTF-16. O atalho também sobe o servidor se ele não estiver de pé; se houver um servidor de build antigo respondendo, ele encerra esse servidor forçadamente e sobe o novo antes de abrir. O navegador abre direto em `http://localhost:3100`, sem digitar endereço e sem modo kiosk que prende a tela: para sair da tela cheia, aperte **Esc**. Erros de subida e encerramentos ficam em `data/codariafood.log`, na pasta do sistema. Em telas de notebook/desktop (acima de 860px), a interface usa escala de 75% em 100% de zoom do navegador; no celular do garçom a escala continua cheia.

Para atualizar sem perder dados: descompacte o pacote novo em outra pasta e dê dois cliques em `atualizar-windows.bat` de dentro dela, como administrador se o Windows pedir. Ele localiza a instalação atual, valida o pacote novo e o destino antes de encerrar qualquer servidor, guarda a versão anterior em `.atualizacao/anterior-manual-<data>`, troca os arquivos preservando a pasta `data`, sobe o build novo e confere a resposta; se não confirmar, volta sozinho para a anterior e sobe ela de novo.
Para remover a tarefa agendada, os atalhos (área de trabalho, menu Iniciar e Inicializar), o registro, as regras de firewall e parar o servidor desta pasta, sem apagar dados nem a pasta do sistema: dois cliques em `desinstalar-windows.bat`

### Acessar

- No caixa: `http://localhost:3100`
- Nos outros aparelhos da mesma rede (garçom, cozinha, celular): `http://IP-DO-CAIXA:3100`
- O app do garçom encontra o caixa automaticamente na rede local, sem IP fixo e sem mexer no roteador. Endereço manual e QR do painel do dono continuam como reserva. A conferência de endereço do app roda de outra origem (`http://localhost`, origem interna do Capacitor), então o caixa libera CORS só para essa origem nas rotas de conferência (`GET /api/login`) e de diagnóstico (`POST /api/logs-garcom`); sem isso o navegador do celular abre o caixa, mas o app recebe bloqueio e diz que não achou o caixa. A resposta da descoberta UDP volta para a porta de origem do app; o app ouve os anúncios do caixa na 3101 e, se o broadcast não responder (roteador/AP bloqueando), varre a sub-rede do Wi-Fi procurando a porta 3100 e conferindo se quem responde é um CodariaFood — o manual continua como reserva.
- Pagamento: em **Configurações → Pagamento e checkout**, "Cliente pode pagar na mesa com o garçom" libera o botão **Receber na mesa** no app do garçom mesmo com "só o caixa fecha": o garçom recebe, a mesa fica aguardando e o caixa fecha depois. Com "garçom pode fechar", o botão vira **Checkout**. No modo "paga no caixa", o app mostra "Checkout no caixa". A troca vale em tempo real nos aparelhos abertos, sem reabrir o app.
- Para descobrir o IP do caixa manualmente: no Linux, `hostname -I`; no Windows, `ipconfig` e procure o endereço IPv4.
- Se outro aparelho não abrir, confira se estão no mesmo Wi-Fi. As regras de firewall 3100/TCP (sistema) e 3101/UDP (descoberta automática do app do garçom) valem **só para a rede local**: no Windows, `RemoteAddress LocalSubnet` nos perfis Domain, Private e Public; no Linux, só as faixas privadas/link-local (10/8, 172.16/12, 192.168/16, 169.254/16) no ufw/firewalld. São conferidas e reaplicadas pelo instalador, a cada abertura do caixa (em processo separado, sem travar o servidor) e após cada atualização pelo sistema — instalação antiga com regra ampla ou só no Private se corrige sozinha ao abrir a versão nova. Se o ufw/firewalld pedir senha e não der para conferir, o sistema registra que **não** liberou e mostra o comando exato, em vez de dizer que está tudo certo. Se o Windows negar por falta de administrador, o motivo fica em `data/codariafood.log` e em `data/firewall-status.json`; nesse caso, abra o atalho/instalador como administrador uma vez. Se o servidor não subir, veja `data/codariafood.log`.
- No próprio caixa (`localhost`), demora ao salvar não é Wi-Fi nem internet: é o servidor local ocupado, reiniciando ou atualizando. Ações administrativas (equipe, cardápio, configurações, cobrança) esperam até 30 segundos; se mesmo assim não responder ao salvar uma pessoa, o sistema confere a lista de Equipe antes de dizer que falhou, para não duplicar. Confira se a pessoa já apareceu antes de tentar de novo e, se repetir, veja `data/codariafood.log`. A mensagem de Wi-Fi só aparece em aparelho remoto (celular, tablet, outro computador da rede).

### Primeiro uso

Em **produção** (padrão, sem nenhuma flag) não existe PIN: a tela de login mostra só credenciais. O dono entra com o e-mail e a senha inicial do CRM (abaixo) e cria em **Equipe** o usuário e a senha de cada pessoa (recepção, cozinha, garçom); sem usuário e senha, a pessoa não é salva. Banco novo em produção nasce zerado (só o usuário dono estrutural, sem credencial, e as mesas livres; nenhum pedido, comanda, entrega, cardápio ou equipe de exemplo) e, ao entrar, o sistema mostra o primeiro uso guiado: nome do estabelecimento, mesas e primeiros itens do cardápio (criando a primeira categoria ali mesmo). Banco que já existe nunca é zerado nem recebe exemplo de novo: mesa ou entrega já aberta continua como está até ser encerrada na operação. O primeiro uso guiado aparece uma vez só: salvar o nome, salvar as mesas, adicionar item ou pular já marca a configuração inicial como concluída no banco, e reabrir o sistema (mesmo já logado) vai direto para a operação, sem pedir nome, mesas e pratos de novo. Estabelecimento que já tem nome próprio ou itens no cardápio também é reconhecido como configurado e não vê os passos iniciais outra vez. Dá para voltar quando quiser em Configurações, Primeiro uso guiado, já com os valores atuais preenchidos; concluir de novo não duplica: mesas são atualizadas nas áreas existentes, categoria com o mesmo nome é reaproveitada e prato com o mesmo nome na mesma categoria é atualizado em vez de criar cópia.

**Modo demo** é só para demonstração: subindo com `CODARIAFOOD_DEMO=1` no ambiente em banco novo, nascem os dados de exemplo (equipe com PIN rápido, cardápio de exemplo) e o PIN rápido volta a existir (dono `1000`, recepção `2000`, cozinha `3000`, garçom 1 `4001`, garçom 2 `4002`) e a tela de login avisa que é demo. Sem a flag, PIN de fábrica não entra nem aparece — nem em banco antigo que já tinha os usuários semeados: eles continuam existindo, mas só entram com credencial criada pelo dono em Equipe (ou, no caso do dono, pelo vínculo com o CRM). Nunca ligue o demo em cliente real.

O dono também entra com o **e-mail e a senha inicial criados pela Codaria no CRM** (Admin CodariaFood → **Login do dono**), no mesmo padrão do Codaria SaaS: no primeiro acesso o sistema pede a troca da senha inicial por uma senha do dono, e a cópia visível no CRM é apagada. Esse primeiro acesso precisa só de internet: o Food já conhece o endereço do CRM de produção, o CRM identifica o restaurante pela senha inicial, pede a troca e devolve a chave do caixa gerada na hora, que o Food grava sozinho sem mostrar na tela — nada de configurar chave na instalação, e o dono não gera chave nenhuma. A mesma chave do caixa alimenta a cópia na nuvem e a conexão de cobrança da Assinatura: depois desse primeiro acesso, a tela de Assinatura já deve aparecer conectada, sem colar endereço nem chave. Se não aparecer, é defeito a corrigir, não passo que o dono pulou. Depois do vínculo, o login do dono funciona **offline** neste caixa, porque aqui fica só o hash da senha, nunca a senha em claro. Com internet, o CRM manda: senha redefinida ou acesso revogado no CRM valem no próximo login online. E-mail e senha do dono vinculado não mudam em Equipe, só no CRM. Não confundir com a senha mestre da Codaria: ela é uma senha local deste caixa (guardada só como hash), definida pela Codaria, que protege alterar chave/endereço de sincronia e de cobrança e restaurar cópia da nuvem. Não é a senha do dono, não é a senha do CRM e o dono comum não precisa defini-la nem usá-la.


### Atualizar sem perder dados

Use o atualizador do pacote novo (`atualizar-linux.sh` ou `atualizar-windows.bat`, rodado de dentro da pasta nova descompactada). Ele valida o pacote novo completo e a pasta de destino antes de encerrar qualquer servidor; pacote incompleto não derruba o caixa. Depois prepara a cópia, encerra o servidor antigo desta pasta, guarda a versão anterior em `.atualizacao/anterior-manual-<data>`, troca preservando `data`, `.env.local` e `.atualizacao`, sobe o servidor e confere o build novo respondendo; se não confirmar, volta sozinho para a anterior. A pasta `data`, com o banco e os backups, nunca é apagada na atualização, e versão anterior/código que falhou nunca são apagados automaticamente.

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

O garçom usa app Android próprio, fora da Play Store, para o aviso sonoro de pedido pronto funcionar mesmo com o app minimizado. O projeto fica em `app-garcom/` e o passo a passo de gerar e assinar o APK, sempre com a mesma chave, está em `app-garcom/README.md`. O pacote gerado com `npm run pacote` sempre leva o APK dentro (`public/downloads/codariafood-garcom.apk`): sem APK em `app-garcom/dist/` nem em `public/downloads/`, a geração para com erro em vez de entregar pacote quebrado (só teste interno pode usar `--sem-apk`). Na atualização pelo sistema, se o pacote novo vier sem o APK, o APK que já está no caixa é mantido na troca de arquivos, e a rota de download também procura na versão anterior guardada; sem arquivo e sem endereço externo, a tela não mostra QR quebrado, só o aviso. Se o servidor local cair, o iniciador reinicia ele sozinho com espera crescente (até 10 quedas em 5 minutos) e registra em `data/codariafood.log`, sem apagar dados: o QR em Configurações → App do garçom e cozinha, no painel do dono, baixa direto do caixa pela rede do restaurante, mesmo sem internet, e mostra o endereço do caixa como reserva manual. Depois de instalar, o app procura o caixa automaticamente na rede local: um caixa encontrado entra direto, mais de um vira lista para escolher, e se o IP mudar o endereço guardado é atualizado pela nova procura. O QR aponta automaticamente para o endereço de rede local do caixa (IP:3100), mesmo com o painel aberto por localhost, e a tela mostra a versão do APK servido (arquivo `public/downloads/codariafood-garcom.json` ao lado do APK). A partir do app **1.0.6**, o celular também se atualiza pelo caixa: ao abrir, confere a versão do APK servido (`GET /api/apk-garcom?info=1`, com `version_code` e SHA-256, CORS só para a origem interna do app), avisa sem travar a operação e, ao aceitar, baixa do caixa, confere o hash e abre o instalador do Android — a confirmação **Instalar** do Android não dá para pular fora da Play Store, e a instalação por cima mantém dados e endereço do caixa. Aparelho em versão anterior entra uma vez pelo QR. Endereço externo continua opcional: cole em Configurações → App do garçom e cozinha ou defina `CODARIAFOOD_APK_URL` antes da primeira subida, e o QR passa a apontar para ele.

A cozinha usa o próprio sistema instalável pelo navegador: abra o endereço do caixa no tablet ou monitor, toque em instalar o app ou adicionar à tela inicial e entre com o PIN da cozinha. Se a cozinha for um monitor secundário do próprio computador do caixa, não precisa de PIN: na Operação, o botão Abrir cozinha abre a tela da cozinha em outra janela já autorizada por quem está no caixa, só com permissão de ver a fila, preparar e finalizar. Fechar a janela encerra esse acesso. Na tela da cozinha, o aviso de pedido novo se silencia apertando **Espaço** (ou tocando no aviso); número + Enter continua iniciando e finalizando o preparo.

## Cópia na nuvem (sincronia)

O caixa é a fonte da verdade e funciona sem internet igual. A sincronia liga sozinha no vínculo automático do primeiro acesso do dono, e instalação antiga já vinculada se liga sozinha uma vez ao atualizar; desligar depois, só com a senha mestre em Configurações → Cópia na nuvem, e caixa vinculado com a sincronia desligada gera o aviso `sincronia_desligada` nos logs do Admin Food. Quando há internet o sistema envia para o serviço configurado uma cópia completa dos dados, os registros novos e o **espelho em tabelas** do restaurante (equipe com login em hash, mesas abertas e andamento delas, comandas, pedidos, pagamentos, caixa, despesas e eventos), de forma incremental por hash. Ação que muda a operação agenda o envio com debounce de 2,5s, sem travar quem clicou; o ciclo de 60s (e a primeira rodada 15s após subir) é a reserva. Falha do espelho nunca derruba eventos nem a cópia completa: fica na fila, aparece na tela e tenta de novo. Sem internet, os envios ficam numa fila guardada no próprio banco e sobem sozinhos quando a conexão volta; reenviar não duplica, porque cada item tem uma chave única e o serviço confirma o que aceitou. O dono vê o estado na tela: sincronizado, aguardando internet ou erro, com os últimos envios registrados.

O código do restaurante (chave do caixa) é gerado pelo CRM e gravado automaticamente neste caixa no primeiro acesso do dono, junto com o endereço padrão do CRM de produção que já vem no código, e vale ao mesmo tempo para a sincronia e para a cobrança da Assinatura (mesma chave, mesmo endereço do CRM). Instalação que já tinha o vínculo gravado só na sincronia recebe a mesma chave na cobrança automaticamente ao abrir o sistema, sem gerar chave nova nem revogar a atual. A senha mestre não nasce com a instalação, não vem do CRM e não tem padrão nem demo: ela é criada na primeira alteração sensível, no campo **Definir a senha mestre da Codaria** (mínimo de 8 caracteres), e fica guardada só como hash neste caixa. Se a tela mostra esse campo, não há senha antiga para procurar: a Codaria escolhe e guarda a primeira ali. Se a tela pede **Senha mestre da Codaria**, ela já foi definida neste caixa alguma vez. Esquecida, a recuperação é local e sem apagar dados: encerrar o CodariaFood pelo botão **Encerrar**, abrir um terminal na pasta instalada e rodar `node scripts/redefinir-senha-mestre.mjs`; o script faz cópia de segurança do banco, remove só o hash da senha mestre e a próxima alteração sensível pede para definir uma nova. Quem tem acesso aos arquivos do caixa consegue rodar a recuperação, por isso ela é operação de suporte presencial/remoto autorizado, nunca botão na tela do dono.

Configurações → Cópia na nuvem continua existindo só para suporte da Codaria: depois de gravados, código, endereço, ligar/desligar a sincronia e restaurar cópia só mudam com a senha mestre da Codaria (guardada só como hash), que só a Codaria tem; o dono não altera. As variáveis `CODARIAFOOD_SINCRONIA_URL` e `CODARIAFOOD_SINCRONIA_CHAVE` no ambiente são só override de desenvolvimento/teste local, não passo de instalação do cliente. O endereço precisa ser `https://` (http só é aceito em localhost, para teste). A chave nunca aparece nas telas da equipe.

Restauração: numa instalação nova ou depois de o computador quebrar, a principal é **Restaurar das tabelas** (Configurações → Só a Codaria → Cópia na nuvem, com senha mestre): baixa as tabelas do banco dedicado e monta o banco preservando configurações, vínculo, chave e instalação deste caixa e o dono vinculado pelo CRM; equipe volta entrando com o mesmo PIN/senha e mesa aberta volta aberta com os itens. **Restaurar cópia completa (reserva)** baixa o último snapshot, confere se é um banco válido e prepara para valer ao reiniciar. Nos dois caminhos os dados atuais ficam em backup, o banco anterior fica guardado na pasta `data` e, com comanda aberta ou aguardando liberação neste computador, a restauração é recusada: a nuvem nunca sobrescreve a operação em andamento daqui. Detalhes e FMEA: [docs/espelho-tabelas.md](docs/espelho-tabelas.md).

Atualização: a sincronia também confere se há versão nova e só avisa o dono na tela. Nada é aplicado sozinho.

### Contrato do serviço de nuvem

O cliente fala com um serviço HTTP simples, com a chave do restaurante no cabeçalho `Authorization: Bearer <chave>`:

- `POST /sincronia/enviar` com `{ instalacao, versao, itens: [{ chave, tipo, criado_em, conteudo }] }`, onde `tipo` é `eventos` (registros novos, com `de`, `ate` e a lista), `snapshot` (cópia completa, com `nome`, `hash` e `conteudo_base64` do banco) ou `espelho` (chave `espelho:{instalacao}:{sequencia}`, conteúdo `{ versao_estrutura: 2, sequencia, gerado_em, tabelas: { <origem>: { linhas, excluidos } } }`, teto de 500 linhas+exclusões por lote, enviado em POST separado para a falha dele não derrubar os outros). Responde `{ aceitos: [chaves], destino: "dedicado" | "master" }`, e o destino vai para o log `sincronia_enviada` no Admin Food. **Enviar agora** força uma cópia completa nova mesmo sem movimento desde o último envio, para conferir o destino na hora. Na **troca de computador**, o caixa novo vinculado não envia nada antes de o dono decidir: se há cópia guardada na nuvem, o envio fica segurado (o snapshot vazio nunca sobrescreve a última cópia), a tela **Cópia na nuvem** oferece **Restaurar das tabelas** (principal), **Restaurar cópia completa (reserva)** ou **Começar do zero neste computador** (os dois com a senha mestre), e só depois da decisão a sincronia volta a enviar. Restaurando, a cópia vale ao reiniciar e a **chave e a instalação novas deste caixa ficam** — a chave do computador antigo que vem dentro da cópia, mesmo revogada, não volta. Item com chave já conhecida deve ser aceito de novo sem duplicar.
- `GET /sincronia/ultimo?instalacao=<id>` responde `{ snapshot: { chave, criado_em, conteudo_base64 } }` com a cópia mais recente daquele restaurante.
- `GET /sincronia/espelho?instalacao=<id>` responde `{ espelho: { instalacao, gerado_em, tabelas: { <origem>: { linhas: [{ id, ... }] } } } }` com as tabelas atuais do banco dedicado daquele restaurante, para a restauração principal.
- `GET /sincronia/versao` responde `{ versao: "x.y.z" }` com a versão mais nova publicada.

Para ligar no Neon: falta um serviço pequeno na frente do Neon Object Storage (e, se quiser acompanhamento de fora, do banco Neon) que implemente essas três rotas, valide a chave de cada restaurante e guarde snapshot e eventos por instalação. O cliente já está pronto contra esse contrato e foi testado com servidor simulado local, incluindo offline enfileirando e online enviando sem duplicar.

## Log em tempo real para suporte

A cada subida o caixa registra o evento info `caixa_iniciado` e, ao vincular com o CRM, `caixa_vinculado`: é a prova de vida que aparece no Admin Food → Logs dos caixas. Erros de rota do caixa, falhas de sincronia e de atualização e o diagnóstico de conexão do app do garçom são registrados numa fila local e enviados ao CRM quase na hora (`POST /sincronia/logs`, mesma chave do caixa), sem nunca travar a operação. Sem internet ou sem vínculo, ficam na fila e sobem sozinhos quando a conexão/vínculo voltar; só saem os que o CRM confirmar. Falha de envio e fila sem vínculo ficam registradas em `data/codariafood.log`, e o dono vê pendentes/vínculo/último envio/último erro em `logs_remotos` no `GET /api/estado`. Senha, PIN, chave, token, CPF e dados da operação nunca entram no log: a sanitização remove e mascara antes de gravar e de novo antes de enviar. No app do garçom, a tela de conexão guarda as últimas tentativas, mostra o motivo específico da falha (timeout, sem resposta, HTTP, resposta que não é CodariaFood) e tem o botão **Copiar diagnóstico** para enviar ao suporte mesmo sem conseguir conectar. Detalhes, contrato e portas/firewall: [docs/logs-tempo-real.md](docs/logs-tempo-real.md). As chaves internas de log (`logs_*`), sincronia, pagamentos e assinatura são do sistema, não do dono: não aparecem na configuração editável da tela e, se uma tela antiga devolvê-las ao salvar, são ignoradas sem apagar o valor guardado — salvar fechamento de mesa, taxa de entrega, repasse ou qualquer outra configuração nunca falha por causa delas.

## Assinatura e cobrança pelo painel central

O CodariaFood entra no painel central CodariaDev (leads-crm) como produto, no mesmo desenho do codaria-saas: planos e preços têm fonte única no CRM, banco compartilhado incluso e banco dedicado opcional configurável, cobrança só Efí cartão/boleto, parâmetros congelados no contrato assinado e suspensão após atraso superior ao prazo do contrato (padrão 15 dias, bloqueio no 16º). Nenhum preço fica inventado no sistema local: plano, valor, banco e vencimento chegam do CRM.

A chave de acesso do restaurante é a mesma da cópia na nuvem e liga a instalação ao contrato. Na mesma conferência da sincronia, o sistema pergunta a assinatura ao serviço e mostra ao dono em Configurações → Assinatura CodariaFood: em dia, vencendo, atrasada, suspensa ou cancelada, com plano, banco, vencimento e botão de pagamento quando o CRM manda o link. Sem internet, vale a última informação conhecida; instalação nunca conferida não bloqueia nada. Aviso de mensalidade atrasada, suspensa ou cancelada aparece em vermelho; só o de vencimento próximo fica amarelo.

Inadimplência sem destruição: aviso na tela do dono antes e durante o atraso. Passado o prazo do contrato, novas comandas, novos pedidos e abertura de turno são bloqueados, mas comandas abertas podem ser encerradas normalmente, relatórios, exportação e backup continuam, e nenhum dado é apagado. Pagou e o CRM registrou, a próxima conferência libera sozinha.

### Contrato para o CRM

Mesmo serviço e mesma chave da sincronia, `Authorization: Bearer <chave>`:

- `GET /assinatura?instalacao=<id>&produto=codariafood` responde `{ assinatura: { plano, plano_nome, valor_centavos, banco: "compartilhado" | "dedicado", banco_valor_centavos, vencimento: "AAAA-MM-DD", dias_suspensao, situacao: "ativa" | "aguardando_assinatura" | "atrasada" | "suspensa" | "cancelada", link_pagamento, contrato } }`. Se essa resposta também trouxer `competencia: "AAAA-MM"`, `modo_pagamento: "manual" | "recorrente"`, `status` da mensalidade vigente e `assinatura_ativa` (booleano), o caixa aproveita; sem eles, mantém o que a API central já informou e não inventa vencimento nem modo.
- O CRM cria a cobrança Efí cartão/boleto na aba Cobranças como já faz para o SaaS, com plano e banco dedicado como linhas da mesma mensalidade quando contratado, e gera o `link_pagamento` da cobrança aberta.
- Pagamento confirmado na Efí ou registrado manualmente no CRM avança o vencimento e volta `situacao` para `ativa`; suspensão e cancelamento no CRM refletem na próxima conferência do caixa.
- A chave é por restaurante/contrato, gerada no CRM na implantação e colada uma vez em Configurações → Cópia na nuvem. Trocar a chave no CRM exige colar a nova no caixa.

Pendente do lado do CRM: cadastrar o produto CodariaFood com planos/preços e opção de banco dedicado, gerar a chave por contrato, implementar a rota `GET /assinatura` no serviço que fica na frente do Neon e ligar a cobrança Efí existente a esse produto. O lado do caixa já está pronto e testado com serviço simulado, incluindo suspensão e liberação.

### API central de pagamentos

Endereço e chave da API central chegam sozinhos no vínculo automático do primeiro acesso do dono (mesma chave do caixa da sincronia); a tela Configurações → Assinatura CodariaFood → Conexão de cobrança da Codaria, atrás da senha mestre local da Codaria, é só para suporte trocar manualmente, e as variáveis `CODARIA_PAGAMENTOS_URL` e `CODARIA_PAGAMENTOS_CHAVE` são override de desenvolvimento/teste. Com a conexão ativa, o dono toca em **Pagar**, paga pelo link e confere o pagamento na mesma tela. Cada chamada leva `Authorization: Bearer <chave>`, `x-codaria-timestamp`, `x-codaria-nonce` único e `x-codaria-assinatura` HMAC-SHA256 do manifesto método, caminho, timestamp, nonce e hash do corpo, com o hash da chave como chave do HMAC, conforme `docs/api-pagamentos.md` do CRM. Rotas usadas: `GET /pagamentos/v1/assinatura`, `POST /pagamentos/v1/cobrancas`, `GET /pagamentos/v1/cobrancas?referencia=...` e `GET /pagamentos/v1/cobrancas?lista=1`.

Antes de gerar, o caixa confere `GET /pagamentos/v1/assinatura` no CRM, que expõe a mensalidade vigente em `competencia`, `vencimento`, `modo_pagamento`, `status` e `assinatura_ativa` (booleano: cartão cadastrado com assinatura recorrente ativa). A referência é estável por competência, `mensalidade-AAAA-MM`, e o `POST /pagamentos/v1/cobrancas` leva `competencia`, `vencimento` e `modo_pagamento` quando conhecidos. Se o CRM não expuser competência nem vencimento, a referência sai do mês atual e nenhum vencimento é inventado a partir do dia de vencimento ou dos dias de atraso. Repetir na mesma competência reaproveita a mesma cobrança pendente, uma só, sem duplicar nem puxar o mês seguinte: mensalidade de dezembro continua sendo a de dezembro mesmo se o dono só tocar em Pagar em janeiro. No modo manual a cobrança é única, no cartão ou boleto escolhido, e nunca vira assinatura; no modo recorrente vai só no cartão, conforme o modo vindo do CRM, sem opção de boleto na tela. Quem agenda a assinatura recorrente é o CRM, com `expire_at` igual ao vencimento da obrigação enviado pelo caixa; o caixa nunca manda `expire_at` nem calcula data de débito.

Recorrente sem cartão cadastrado (`situacao: "aguardando_assinatura"` ou `assinatura_ativa: false`) nunca vira assinatura ativa no caixa, e situação desconhecida também não. Mensalidade com `status` `paga`, `paga_externa` (paga por fora e registrada no CRM, conta como paga) ou `assinatura_ativa: true` no cartão não mostra botão Pagar de novo nem gera cobrança nova da mesma competência. Cobrança `substituida`, `cancelada` ou `encerrada` também não é pagável: o link dela some, e o botão Pagar passa a consultar no CRM a cobrança atual daquela competência em vez de reabrir a encerrada. Assinatura suspensa ou cancelada na API bloqueia novas comandas, pedidos e turno como acima; pagamento confirmado e conferido reativa. A conferência também roda sozinha de hora em hora quando configurada e junto do botão de sincronizar. Sem endereço e chave, nada muda: vale o acompanhamento pela cópia na nuvem descrito acima, com o mesmo botão Pagar quando o CRM manda o link. Nenhuma credencial da Efí fica no caixa, só o endereço da API e a chave deste restaurante, que nunca aparece nas telas da equipe.

Para testar de verdade: subir o CRM em preview com banco de homologação e Efí de homologação, rodar a migration `0016_api-pagamentos.sql`, gerar a chave do serviço CodariaFood no CRM (`POST /api/pagamentos/chaves` com login de administrador), colar endereço do preview e chave na conexão de cobrança com a senha mestre, tocar em Pagar, pagar no link de homologação e tocar em "Já paguei, conferir".

### Tela Cobrança do dono (paridade com o Codaria SaaS)

Em Configurações → Assinatura CodariaFood, o dono vê a seção **Cobrança** completa, igual à tela do dono do Codaria SaaS: total mensal (plano + banco dedicado quando contratado, valores vindos do CRM, nenhum preço inventado no caixa), próximo vencimento, **cobranças pendentes** com tipo, descrição, vencimento, valor e status, botão **Pagar** em cada cobrança pagável (link direto quando o CRM já gerou, ou geração pela mesma referência quando ainda não há link) e assinatura ativa no cartão sem botão Pagar. A **implementação** pendente aparece separada da mensalidade, com valor fechado e sem multa nem juros, pagável pelo mesmo botão. O **histórico** mostra só cobranças pagas, incluindo implementação paga e mensalidade paga por fora; substituída, cancelada e encerrada não aparecem como pendentes nem no histórico e nunca têm link. Multa e juros, quando o CRM lança, são só da mensalidade vencida.

A lista vem de `GET /pagamentos/v1/cobrancas?lista=1`, com a mesma autenticação HMAC das outras rotas, retornando as cobranças do serviço da chave em `{ cobrancas: [{ referencia, tipo: "mensalidade" | "implementacao" | "avulsa", descricao, competencia, vencimento, valor_centavos, status, pagavel, assinatura_ativa, modo_pagamento, link_pagamento, paga_em }] }`. O cliente é tolerante: aceita também os nomes alternativos já usados na ponte do SaaS (`kind`, `amountCents`, `dueDate`, `paidAt`, `description`, `linkPagamento`) e, se o endpoint ainda não existir, responder erro ou a internet cair, a tela degrada para o estado atual da mensalidade e para a última lista conhecida, guardada localmente no caixa, sem travar a operação offline. A conferência da lista roda junto do botão de conferir, da criação de cobrança e da conferência automática de hora em hora. Pagar uma implementação ou avulsa da lista reaproveita a referência dela e manda o valor que veio do CRM na lista, nunca um preço calculado no caixa, e não sobrescreve a mensalidade vigente nem a assinatura. Garçom, cozinha e recepção não recebem assinatura nem cobranças nas respostas do sistema; só o dono vê e paga.

Exclusão do cliente no CRM: apagar o cadastro deve ser sempre permitido, mesmo com banco dedicado, inclusive quando o cliente não quer mais os serviços. O que apaga é o cadastro dele no CRM; o banco dedicado é do cliente, não é apagado, não é tocado e não bloqueia a exclusão. A confirmação precisa ser consciente e dizer isso com todas as letras antes de apagar. Histórico e contrato seguem a regra de retenção já existente no CRM, sem exceção nova por causa do dedicado.

## Som personalizado da cozinha

Para usar um toque próprio no aviso de pedido novo, coloque um arquivo chamado `cozinha.mp3` ou `cozinha.wav` na pasta `public/sons` do sistema instalado e reinicie o sistema. Quando o arquivo existe, ele toca no aviso da cozinha; sem arquivo, vale o bip gerado automaticamente, com a intensidade escolhida em Configurações → Avisos e impressão.

## Login do dono (CRM)

- A Codaria cria o login no CRM (Admin CodariaFood → **Login do dono**: nome e e-mail do dono) e repassa a senha inicial gerada, que fica visível no CRM até a troca.
- Instalação no cliente, em 3 passos: **abrir** o CodariaFood, **entrar** em Usuário e senha com o e-mail e a senha inicial, **trocar a senha** quando o sistema pedir. Nada além disso: sem colar chave, sem configurar endereço, sem variável de ambiente.
- Por baixo: caixa sem vínculo chama o CRM no endereço padrão de produção sem chave; o CRM só aceita esse caminho com senha inicial ainda pendente, identifica o restaurante por ela e, na troca (`POST /codariafood/login-dono/trocar-senha`), gera/rotaciona a chave do caixa e devolve no vínculo, que o Food grava sozinho. A troca apaga a cópia visível no CRM e vincula o dono neste caixa guardando só o hash scrypt da nova senha. Caixa já vinculado valida com a chave guardada, no escopo do serviço dela.
- Trocar de caixa ou reinstalar com a senha já trocada: a Codaria gera uma **senha inicial nova** no CRM (Login do dono → Gerar senha inicial nova) e o dono repete os 3 passos no caixa novo; o vínculo novo revoga a chave do caixa anterior, que perde o acesso online (offline ele segue entrando pelo hash local até ser desligado). Um login não vincula caixa de outro restaurante: a senha inicial é de um serviço só, e instalação já vinculada a outro contrato é recusada.
- Depois do vínculo, sem internet o dono continua entrando pelo hash local, com bloqueio de 5 tentativas erradas = 15 minutos (o mesmo vale online, no CRM). A troca da senha inicial exige internet.
- Login local antigo do dono (criado em Equipe/primeiro uso) continua funcionando; ao vincular o login do CRM, ele assume o usuário dono deste caixa, mantendo o histórico. PIN rápido e PINs de fábrica só existem no modo demo (`CODARIAFOOD_DEMO=1`); em produção, dono e equipe entram só com credenciais.

## Modalidades, conexão e self-service

Inclusos na mensalidade, sem cobrança a mais: PDV/caixa, garçom mobile, ponto fixo (aparelho compartilhado para todos os garçons) e cozinha. Cobrança a mais: só o self-service (tablet por mesa, cliente pede), como módulo adicional ativado no CRM; o dono também liga/desliga nas configurações do Food.

O caixa é terminal compartilhado: nenhum campo de login, PIN, senha de equipe, senha mestre ou chave pede para o navegador salvar a senha (`autocomplete` desligado, PIN como código de uso único). O dono digita e-mail e senha normalmente, sem preenchimento automático neste computador. Alguns navegadores ignoram esse pedido em formulários de login; se o aviso **Salvar senha?** ainda aparecer, escolha **Nunca** uma vez naquele navegador.

O tipo do login define a tela que abre, sempre pela mesma tela de login: dono, caixa/PDV, garçom mobile, ponto fixo (login de garçom marcado como ponto fixo pelo dono em Equipe, com o ponto fixo ligado nas configurações) e cozinha. Login de terminal não acessa as outras áreas. PIN rápido é só do modo demo; em produção, usuário e senha próprios para todo mundo, inclusive ponto fixo e cozinha.

Sem internet a operação continua igual (internet só serve à cópia na nuvem e à cobrança). Sem rede local no aparelho, pedido fica em fila no aparelho com aviso claro de que a cozinha ainda não recebeu, sincroniza sozinho quando voltar sem duplicar, e conflito de mesa fechada no meio-tempo cai para decisão do caixa. Matriz completa, cenário por cenário: [docs/cenarios-conexao.md](docs/cenarios-conexao.md).

## Atualização pelo sistema (sem baixar zip, sem executar bat)

A partir da 0.3.0 o CodariaFood se atualiza por dentro: na tela do dono aparece o aviso **Atualização disponível** com a versão atual e a nova, e o botão **Atualizar agora**. Nada de baixar arquivo nem rodar instalador.

Como funciona:

1. O caixa lê o manifesto público em `atualizacao.json` na raiz do repositório (`https://raw.githubusercontent.com/codariadev/codariafood/main/atualizacao.json`, sem login do cliente), com `versao`, `build_id`, `pacote_url` (pacote `.tar.gz` hospedado em link público, destino final: asset da release no GitHub), `sha256` e `notas`.
2. Ao tocar em Atualizar agora, o atualizador (`scripts/atualizar-sistema.mjs`, copiado para `data/atualizacoes/` para sobreviver à troca) baixa o pacote, confere o SHA-256 e só então mexe na instalação. Hash errado ou download falho: nada muda.
3. O pacote novo é validado completo (build anunciado, `server.js`, dependências e iniciador dentro do pacote) **antes** de encerrar qualquer servidor; só então o servidor antigo desta pasta é encerrado forçadamente para trocar os arquivos.
4. A pasta `data` (banco, configurações, chave de sessão, perfil do navegador), o `.env.local` e a `.atualizacao` nunca são tocados pela troca. A versão anterior fica guardada em `.atualizacao/anterior-<data>` e nunca é apagada automaticamente; um journal em `.atualizacao/journal.json` registra cada fase da troca.
5. A versão nova sobe e precisa responder em `/api/login` com o `build_id` do manifesto. Se não responder, o atualizador volta sozinho para a versão anterior, sobe ela de novo e mostra o erro na tela do dono, com log em `data/codariafood.log` e status em `data/atualizacao-status.json`.
6. Sem internet, a verificação só avisa que não conseguiu verificar; a operação continua offline normalmente.
7. Windows e Linux: o pacote é o mesmo `.tar.gz` (o `tar` vem no Windows 10+ e no Linux), e o encerramento forçado usa o mesmo `scripts/encerrar-servidor-antigo.mjs` do instalador.

Publicar uma versão nova: gerar o pacote (`npm run pacote`), hospedar o `.tar.gz` em link público, atualizar `atualizacao.json` na `main` com versão, build, URL e SHA-256 do arquivo. Quem já tem a 0.3.0 ou mais nova recebe o aviso na tela do dono. Instalação anterior à 0.3.0 não tem o atualizador: precisa da instalação completa da 0.3.0 uma única vez, e nunca mais baixa zip.

## Atualização silenciosa e publicação pelo GitHub

O caixa se atualiza sozinho, sem o dono baixar nem executar nada:

- Ao abrir e a cada 6 horas, o sistema lê o manifesto público `atualizacao.json`, baixa a versão nova em segundo plano e confere o SHA-256, sem atrapalhar a operação. A leitura fura o cache de 5 minutos do GitHub raw (parâmetro de tempo na URL), então versão recém-publicada aparece na hora; a tela do dono confere ao abrir, a cada 5 minutos e ao voltar para a janela. O aviso de atualização só aparece na tela do dono.
- A troca acontece na próxima abertura, antes de começar a operar, mesmo com mesa ou pedido guardado aberto no banco (servidor desligado é o momento seguro; os dados ficam na pasta `data`, fora da troca, e as mesas voltam exatamente como estavam, com cópia de segurança do banco feita antes da troca e nunca apagada automaticamente). Fechar só o navegador não fecha o servidor (ele roda pela tarefa agendada): ao abrir pelo atalho com atualização preparada, o atalho reinicia o servidor uma vez para aplicar. Com o sistema no ar e mesa ou pedido aberto, **Atualizar agora** pede confirmação do dono e atualiza mesmo assim, preservando mesas, pedidos e login; sem confirmação, ela fica pronta e entra ao encerrar e reabrir.
- A troca é do conjunto inteiro de arquivos: a versão antiga sai inteira e a nova entra no lugar, sem sobrar arquivo obsoleto gerando conflito. Só a pasta `data` e o `.env.local` do cliente ficam fora da troca.
- Gatilho do **Atualizar agora**: antes de trocar o código, o sistema verifica a sincronização e sincroniza as pendências (eventos, cópia completa e espelho em tabelas) para a versão nova voltar de onde parou com a nuvem em dia. Se não conseguir sincronizar (sem internet, por exemplo), a atualização segura e o dono escolhe **Sincronizar e atualizar** ou **Atualizar mesmo assim** — os dados locais ficam guardados e a sincronia continua depois. Sem sincronia ativa ou sem vínculo, não trava: atualiza normalmente.
- Ao tocar em **Atualizar agora**, a tela espera o servidor novo responder (conferindo a cada 1,5s com timeout curto, sem travar na queda do servidor antigo) e recarrega sozinha na versão nova, sem F5. Nenhum cmd fica visível: servidor, atualizador e descompactação rodam ocultos no Windows (`windowsHide`).
- O botão **Atualizar agora** lança o atualizador fora da árvore de processos do servidor, para ele conseguir encerrar o servidor antigo e o supervisor sem ser encerrado junto, sem exigir administrador do dono. Só um servidor disputa a porta 3100: iniciador que encontra outro CodariaFood respondendo sai sem brigar pela porta.
- Recuperação pós-atualização sem forçar fechamento: no Linux, o servidor novo sobe pelo serviço `codariafood.service` (ou em unidade systemd própria), nunca como processo solto dentro do grupo do atualizador — era isso que fazia o sistema mostrar "atualizado", cair segundos depois com o banner de servidor sem resposta e o F5 parar na tela sem conexão. Se mesmo assim o servidor demorar ou reiniciar, o banner reconfere a cada 2 segundos e some sozinho quando o caixa voltar, sem F5, sem fechar a janela e sem pedir login de novo, registrando `conexao_recuperada` nos logs do Admin Food; a tela sem conexão do PWA procura o caixa sozinha e entra quando ele responder.
- Se a versão nova não subir ou não confirmar o health na abertura, o sistema volta sozinho para a anterior e segue operando, guardando o código que falhou em `.atualizacao/falhou-<data>`. Se cair a energia no meio da troca, a próxima abertura lê o journal, detecta a raiz parcial e restaura a versão anterior antes de operar. Se a troca falhar antes de começar, nada é alterado. O aviso **Atualização adiada** diz o motivo em linguagem simples, com o motivo técnico registrado logo abaixo e detalhes em `data/codariafood.log`. Depois de 3 falhas seguidas na mesma versão, o sistema para de tentar sozinho e espera o dono tocar em **Atualizar agora**.

Publicar versão nova é um passo, igual deploy: ajuste a versão no `package.json`, merge na `main`, crie a tag `vX.Y.Z` e envie. O GitHub Actions compila o APK do garçom e o pacote completo, publica o asset na release e aponta o manifesto para ele. Passo a passo, permissões de uma vez só, chave definitiva do APK, rollback e a expiração do link temporário da 0.3.1 em 30/12/2026 estão em `docs/publicacao-automatica.md`.

## Sair e Encerrar

No checkout do PDV, os atalhos **1** (dinheiro), **2** (cartão, depois 1 crédito ou 2 débito) e **3** (Pix) já levam o foco ao próximo campo do fluxo: recebido em dinheiro ou valor nesta forma. **Tab** anda só dentro do checkout, na ordem da tela, sem cair no botão ✕ de fechar nem no fundo; **Esc** volta e **Enter** finaliza.

**Sair** só desloga o usuário e volta para a tela de login; o servidor continua rodando para a equipe. **Encerrar** (só o dono, só no próprio computador do caixa) fecha tudo: servidor, supervisor e janela. Os dados ficam guardados; para voltar, abra pelo atalho. Fechar só a janela do navegador não encerra o servidor.

## Layout sem corte

A operação cabe na tela sem rolagem horizontal: título longo trunca e **Sair**/**Encerrar** ficam inteiros; o card de pedidos offline rola só a lista interna, com **Aprovar e lançar**/**Descartar** sempre alcançáveis; a grade de mesas encolhe e rola por dentro. No celular e no app do garçom, a página usa `viewport-fit=cover` com safe-area no topo, laterais e rodapé, para nada ficar sob a barra de status nem cortado embaixo.

## Avisos legíveis

Todo aviso do sistema (erro, sem conexão, pedido aguardando, assinatura, atualização, login e app do garçom) usa fundo escuro sólido da cor do aviso com texto claro e borda forte, no desktop e no celular. Nada de texto claro sobre fundo claro: o aviso tem que dar para ler de longe, no meio do serviço.

## Atualização pelo sistema

A versão nova baixa em segundo plano e fica pronta sem interromper o serviço. Mesa ou pedido aberto não prende mais a atualização: na abertura ela entra sozinha preservando a operação guardada, e com o sistema no ar o dono confirma em **Atualizar agora** para atualizar mesmo assim (cópia de segurança do banco antes da troca, mesas, pedidos e sessão preservados; F5 não desloga). No Linux, o botão **Atualizar agora** roda o atualizador fora do serviço do CodariaFood, para ele não ser encerrado junto com o servidor antigo durante a troca. Se a troca não entrar, a tela para de tentar em loop e mostra o aviso na versão anterior, sem perder dados.

## Menu lateral

No computador, todos os botões do menu lateral (Operação, Financeiro, Relatórios, Cardápio, Equipe e Configurações) têm a mesma largura e altura, ocupando toda a largura do menu; o botão da seção aberta aparece destacado no mesmo tamanho dos demais.

## Mesa sem itens, sessão, número digitado e pagamento do garçom (0.3.17)

- **Fechar mesa sem itens:** mesa aberta sem pedidos e sem total tem o botão **Fechar mesa sem itens** no caixa e no garçom; ela volta a ficar livre direto, sem pagamento e sem passar pela limpeza. Com couvert ou taxa cobrando, o fechamento segue o checkout normal.
- **Sessão não cai por um 401 isolado:** se o servidor responder 401 com o sistema em uso (reinício, troca de instância), a tela reconfere algumas vezes antes de pedir senha de novo e registra o ocorrido nos logs (`sessao_401_reconferindo`/`sessao_caiu`) para aparecer no Admin Food.
- **Número de mesa inexistente:** digitando no caixa, número que não existe (ou é de área desligada) fica vermelho com o aviso na tela e o Enter não abre; Esc cancela e Backspace corrige.
- **Pagamento pelo garçom igual ao PDV:** ao receber na mesa, o garçom informa o modo de pagamento (dinheiro, crédito, débito, Pix, partes mistas e recebido em dinheiro com troco). O caixa só confere: sem dinheiro, confere e confirma; com dinheiro, informa o valor que o garçom entregou e confirma, com troco ou diferença registrada no pagamento e no histórico.

## Tela cheia e tamanho da interface

No topo da tela do computador ficam os botões **−**, **%**, **+** e **Tela cheia**: o zoom ajusta o tamanho da interface (em monitor grande, 1920×1080, o padrão já abre maior que no notebook 1366×768) e a escolha fica guardada neste computador para as próximas aberturas. **Tela cheia** alterna entrar e sair; se o navegador não deixar, a tecla F11 faz o mesmo.

## Versão visível

A versão atual do sistema aparece discreta no topo da tela do caixa e do garçom (celular inclusive) e no rodapé do menu lateral no desktop. Na tela inicial do app do garçom aparece a versão do app. Serve para conferir de relance se a atualização já entrou.

## Download de teste (temporário)

Build completo de teste (0.3.17), para instalação limpa, com o app do garçom **1.0.7** dentro do pacote:

Pacote completo autossuficiente: o servidor já compilado e as dependências (`node_modules/next`, React) vão dentro do arquivo, sem baixar nada nem rodar `npm install` no computador do restaurante. A 0.3.15 saiu incompleta (sem `node_modules/next`, erro `Cannot find module 'next'` no Linux) e não deve ser instalada; a geração do pacote agora confere as dependências dentro do arquivo e para com erro se faltar alguma, e o atualizador recusa pacote incompleto sem trocar nada. Esta versão também traz as partes do pagamento visíveis no checkout e a sincronia das pendências antes de atualizar: no botão **Atualizar agora**, se não conseguir sincronizar, segura a atualização e o dono escolhe sincronizar e atualizar ou atualizar mesmo assim. Na abertura do caixa, antes de qualquer tela aparece **Procurando atualização…**: havendo versão nova, ela baixa e aplica antes de abrir o sistema (mesas, pedidos, login e fila de sincronia ficam guardados na pasta `data`, com cópia de segurança do banco antes da troca); sem atualização ou sem internet, abre direto, sem prender o restaurante. Depois de atualizar, o primeiro início envia os logs desse início para o Admin Food antes de abrir. Atualização que surge com o sistema aberto não baixa na hora: fica agendada para o próximo início e a tela do dono avisa que ela aplica na próxima abertura (o botão **Atualizar agora** continua disponível para o dono antecipar, com a sincronia antes da troca).

https://muse.ai/files/1467864823082948/1031589296177582/jg85sc9ql8yx1aq4hien4wfj/codariafood-completo-0.3.17.zip

Link temporário de teste, válido até 31/12/2026 às 15h44 (horário de Brasília). O destino final é o asset da release no GitHub, publicado pela publicação automática.

## Auditoria 1.0.3 — pacote A (1.0.4)

- **Checkout não some com dinheiro:** fechar mesa com itens pelo caminho antigo (`checkout_mesa` do dono/recepção ou `confirmar_checkout`) exige as formas de pagamento e grava o pagamento igual ao PDV; sem formas, só fecha mesa vazia com total zero. Confirmar o recebimento do garçom usa as formas que ele registrou.
- **Sessão renovável e revogável:** dono/caixa/cozinha (12h) e garçom (30 dias) renovam deslizando em uso, no cookie e no token do aparelho; **Sair** revoga na hora e trocar PIN/senha derruba as sessões antigas daquela pessoa.
- **Configuração sem reverter:** campo em edição não é sobrescrito pela atualização automática da tela, salvar manda só o que mudou e o servidor grava tudo numa transação só.
- **Senha mestre:** caixa sem senha mestre não abre suporte nem restaura; define a senha (mínimo 8 caracteres) no mesmo pedido e ela passa a proteger os próximos.
- **QR da comanda com validade:** o link do cliente vale 24h (regenerar renova) e expira minutos depois do checkout; o QR só aponta para o endereço deste caixa.
- **Primeiro uso completo:** salvar nome e mesas não conclui o guia; só o passo final ou **Pular por agora** conclui.
- **Cooldown é regra de repasse:** espera e teto decidem se a mesa conta no repasse de quem abriu; não bloqueiam abrir mesa no salão.
- O pacote não leva mais script perigoso que apaga dados, e o gerador recusa `.env.example` com qualquer valor preenchido.

## Tela cheia e tamanho da interface

No topo da tela do computador ficam os botões **−**, **%**, **+** e **Tela cheia**: o zoom ajusta o tamanho da interface (em monitor grande, 1920×1080, o padrão já abre maior que no notebook 1366×768) e a escolha fica guardada neste computador para as próximas aberturas. **Tela cheia** alterna entrar e sair; se o navegador não deixar, a tecla F11 faz o mesmo.

## Versão visível

A versão atual do sistema aparece discreta no topo da tela do caixa e do garçom (celular inclusive) e no rodapé do menu lateral no desktop. Na tela inicial do app do garçom aparece a versão do app. Serve para conferir de relance se a atualização já entrou.

## Download de teste (temporário)

Build completo de teste (0.3.17), para instalação limpa, com o app do garçom **1.0.7** dentro do pacote:

Pacote completo autossuficiente: o servidor já compilado e as dependências (`node_modules/next`, React) vão dentro do arquivo, sem baixar nada nem rodar `npm install` no computador do restaurante. A 0.3.15 saiu incompleta (sem `node_modules/next`, erro `Cannot find module 'next'` no Linux) e não deve ser instalada; a geração do pacote agora confere as dependências dentro do arquivo e para com erro se faltar alguma, e o atualizador recusa pacote incompleto sem trocar nada. Esta versão também traz as partes do pagamento visíveis no checkout e a sincronia das pendências antes de atualizar: no botão **Atualizar agora**, se não conseguir sincronizar, segura a atualização e o dono escolhe sincronizar e atualizar ou atualizar mesmo assim. Na abertura do caixa, antes de qualquer tela aparece **Procurando atualização…**: havendo versão nova, ela baixa e aplica antes de abrir o sistema (mesas, pedidos, login e fila de sincronia ficam guardados na pasta `data`, com cópia de segurança do banco antes da troca); sem atualização ou sem internet, abre direto, sem prender o restaurante. Depois de atualizar, o primeiro início envia os logs desse início para o Admin Food antes de abrir. Atualização que surge com o sistema aberto não baixa na hora: fica agendada para o próximo início e a tela do dono avisa que ela aplica na próxima abertura (o botão **Atualizar agora** continua disponível para o dono antecipar, com a sincronia antes da troca).

https://muse.ai/files/1467864823082948/1031589296177582/jg85sc9ql8yx1aq4hien4wfj/codariafood-completo-0.3.17.zip

Link temporário de teste, válido até 31/12/2026 às 15h44 (horário de Brasília). O destino final é o asset da release no GitHub, publicado pela publicação automática.

## Instalação antiga travando no Windows

Se a instalação antiga estiver travando a atualização, feche o CodariaFood, reinicie o notebook e tente de novo pelo pacote completo; dados nunca são apagados automaticamente e a pasta `data` é preservada.

## Configurações com submenu e áreas de mesas

No desktop do dono, **Configurações** abre um submenu na barra lateral: **Meu restaurante**, **Dinheiro**, **Equipe e avisos** e **Só a Codaria** (assinatura, cópia na nuvem e backup, com o sensível separado). Cada assunto mostra só os cartões dele, um em cima do outro, com o estado atual no selo.

Em **Configurações → Meu restaurante → Mesas e áreas**, cada área tem **Usar esta área?**: restaurante só com mesas internas ou só externas desliga a outra. Área desligada some da operação e do garçom, mas mesas e histórico ficam guardados e dá para religar. Com mesa aberta na área, o sistema avisa quais são e não desliga; pelo menos uma área precisa ficar ligada. No primeiro uso guiado, quantidade zero numa área não gera nenhuma mesa naquela área (área externa com 0 não cria mesa fantasma) e a contagem de mesas do caixa e do garçom é a mesma. Área desligada não aparece no garçom nem abre pelo número digitado.

> **Restaurar escolhendo a cópia e preservação:** em Configurações → Só a Codaria → Cópia na nuvem, **Ver cópias guardadas na nuvem** lista data, instalação e tamanho de cada cópia, 4 por página, numa tela só sem rolagem (configuração à esquerda, cópias à direita); chave de acesso e senha mestre ficam fora da operação normal, só no **Suporte Codaria** atrás da senha mestre; a restauração baixa a escolhida, inclusive de outro computador/versão. Caixa recém-vinculado com decisão pendente não mostra o primeiro uso antes de restaurar ou começar do zero, nem depois de baixar a cópia e antes de reiniciar: a restauração (cópia completa reserva ou tabelas) traz nome e configurações guardadas e já marca o primeiro uso como concluído, sem pedir nome do estabelecimento de novo. Antes de decidir, o aviso **Este computador é novo** abre direto a lista de cópias já carregada, com a cópia mais recente de outro computador pré-selecionada. Backup local e cópia na nuvem antigos nunca são apagados automaticamente; retenção só com decisão explícita do Lucas.
