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

## Rodar no computador do caixa

Requer Node.js 22 ou mais novo.

Linux e Windows, no terminal dentro da pasta do CodariaFood:

```
npm install
npm run build
npm run iniciar
```

Abra `http://localhost:3100` no caixa. Em outro aparelho da mesma rede, abra `http://IP-DO-CAIXA:3100`. Para descobrir o IP do caixa: no Linux, rode `hostname -I`; no Windows, rode `ipconfig` e procure o endereço IPv4.

## PINs do primeiro acesso

- Dono: `1000`
- Recepcionista: `2000`
- Cozinha: `3000`
- Garçom 1: `4001`
- Garçom 2: `4002`

Troque todos os PINs no primeiro acesso do dono, em “Pessoas e PINs”. Cada pessoa precisa de PIN próprio.

## Testar o fluxo

Com o servidor rodando em outro terminal:

```
npm test
```

O teste entra como dono, confere áreas, mesas e cardápio, altera configurações, cria e exclui item, prova que garçom não altera configuração, que garçom não faz checkout no modo caixa nem na mesa de outro, que mesa em limpeza não abre nem recebe pedido e só libera após limpeza com registro, que cozinha não abre mesa e não recebe mesas nem áreas, e roda o pedido completo: lançar com adicional e retirada, bloquear checkout com pedido pendente, iniciar preparo, finalizar, entregar, conferir os quatro marcos, checkout do garçom no modo mesa, confirmação do caixa, aguardando limpeza e liberação final.

## Backup

Pare o servidor e copie `data/codariafood.db`. Esse arquivo guarda usuários, mesas, cardápio, configurações e registros.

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
