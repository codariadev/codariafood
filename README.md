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
- Mesa com pedido ainda não entregue não pode ser liberada.

## Rodar no computador do caixa

Requer Node.js 22 ou mais novo.

```bash
cd ~/workspace/codariafood-v2
npm install
npm run build
SESSION_SECRET="troque-por-uma-frase-longa-e-secreta" npm start
```

Abra `http://localhost:3100` no caixa. Em outro aparelho da mesma rede, abra `http://IP-DO-CAIXA:3100`. Para descobrir o IP no Linux, rode `hostname -I`.

## PINs do primeiro acesso

- Dono: `1000`
- Recepcionista: `2000`
- Cozinha: `3000`
- Garçom 1: `4001`
- Garçom 2: `4002`

Troque todos os PINs no primeiro acesso do dono, em “Pessoas e PINs”. Cada pessoa precisa de PIN próprio.

## Testar o fluxo

Com o servidor rodando em outro terminal:

```bash
cd ~/workspace/codariafood-v2
npm test
```

O teste entra como dono, confere áreas, mesas e cardápio, altera configurações, cria e exclui item, prova que garçom não altera configuração, que um garçom não libera mesa nem lança pedido na mesa de outro, que cozinha não abre mesa e não recebe mesas nem áreas, que recepção abre e libera mesa, e roda o pedido completo: lançar com adicional e retirada, bloquear liberação com pedido pendente, iniciar preparo, finalizar, entregar e conferir os quatro marcos com responsáveis.

## Backup

Pare o servidor e copie `data/codariafood.db`. Esse arquivo guarda usuários, mesas, cardápio, configurações e registros.

## Próximas fatias

Fechamento e pagamento configurável com confirmação no PDV; app Android do garçom; relatório de tempo e cálculo de repasse com cooldown; impressora; endurecimento de operação. Cobrança do restaurante para a Codaria segue pela aba Cobranças do CRM, igual ao SaaS, com filial extra como mensalidade extra. Certificado NFC-e futuro fica no banco dedicado do cliente, nunca no banco central.
