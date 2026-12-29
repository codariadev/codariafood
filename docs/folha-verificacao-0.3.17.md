# Folha de verificação — CodariaFood 0.3.17

Data: 2026-12-29. Pacote: mesa sem itens, sessão caindo, mesa fantasma
(21 no garçom × 20 no caixa), número inexistente vermelho sem Enter e
pagamento do garçom igual ao PDV com conferência no caixa.

## Causas (5 Porquês resumido)

- Mesa sem itens não fechava: checkout com total zero enviava `formas: []`,
  o servidor caía no fallback legado com forma vazia e recusava
  "Forma de pagamento inválida".
- Mesa fantasma: a configuração inicial com área externa 0 gerava 1 mesa
  (`Math.max(1, externas)`), a mesa 21, em área desligada; o garçom não
  filtrava área desligada e mostrava 21, o caixa filtrava e mostrava 20.
- Login caindo: um único 401 em `/api/estado` deslogava na hora, sem
  reconferir; não havia log do episódio. Causa do 401 no caixa do Lucas
  não confirmada sem o log novo — a 0.3.17 reconfere antes de pedir senha
  e registra `sessao_401_reconferindo`/`sessao_caiu` nos logs remotos.
- Checkout do garçom não informava modo de pagamento; o caixa redigitava.

## Verificações rodadas (fluxo real, servidor demo local)

- `scripts/testar-mesa-vazia-garcom-pagamento.mjs`: 52 verificações OK —
  garçom e caixa fecham mesa sem itens voltando livre sem pagamento; modo
  caixa bloqueia checkout do garçom com itens (403); sem forma recusa
  (400); Pix do garçom fica para o caixa conferir e confirmar; dinheiro
  com recebido/troco e diferença de 500 centavos registrada na
  conferência; mesa 21 de área desligada não abre (400) nem no garçom nem
  no caixa; área com quantidade 0 não gera nenhuma mesa; caixa e garçom
  contam as mesmas mesas.
- `scripts/testar-fluxo.mjs`: 460 verificações OK (fluxo completo,
  checkout, PDV, sincronia, espelho, assinatura, pagamentos).
- `scripts/testar-config-interna.mjs`: 53 verificações OK (salvar cada
  configuração, dado interno preservado).
- `scripts/testar-banco-novo.mjs`: 11 verificações OK (banco novo zerado).
- Typecheck limpo; build de produção limpo.
- Instalação limpa do pacote final em pasta nova: verificado na geração
  (servidor responde, home 200, APK 1.0.7 servido do pacote).

## Não provado nesta rodada

- Sessão no caixa real do Lucas (causa do 401 só com o log novo).
- Número vermelho e painel de pagamento do garçom em aparelho/navegador
  real dele; prova foi código + fluxo de servidor ponta a ponta.
- Espelho: `checkout_formas_json` sobe no espelho; CRM atual ignora
  coluna desconhecida na whitelist, então a restauração das tabelas pode
  não trazer as formas de um checkout em andamento — snapshot reserva
  continua valendo. Atualizar a whitelist do CRM é o próximo passo.
