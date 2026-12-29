# Folha de verificação — CodariaFood 0.3.19

Data: 2026-12-29. Pacote: cozinha silencia com Espaço, bloco da
direita só "Próximos" e conferência do garçom autopreenchida.

## Correções

- Cozinha: **Espaço** silencia o aviso de pedido novo (banner e ajuda
  atualizados); Enter sem número não silencia mais. Espaço não rola a
  tela, não ativa botão focado e segurar não repete.
- Bloco da direita da cozinha só **Próximos**: sem instruções, sem
  espera/contagem de itens e sem lista de em preparo/prontos.
- Conferência do recebimento do garçom: forma e valor autopreenchidos
  do que o garçom lançou (ex.: Pix R$ 50,00 já selecionado); com a
  conferência cobrindo o total, os controles de pagamento somem e o
  caixa só confere e confirma ("Confirmar conferência"). Dinheiro
  continua pedindo o valor entregue pelo garçom. Se desconto/acréscimo
  deixar restante, os controles voltam para completar.

## Verificações rodadas

- `scripts/testar-cozinha-espaco.mjs`: 14 verificações OK.
- `scripts/testar-fluxo.mjs`: 460 verificações OK (servidor demo com
  rotas de teste, pacote final).
- `scripts/testar-mesa-vazia-garcom-pagamento.mjs`: 52 OK.
- `scripts/testar-config-interna.mjs`: OK. `testar-banco-novo.mjs`: OK.
- `testar-copia-nuvem-layout.mjs`: 9 OK.
  `testar-recuperacao-pos-atualizacao.mjs`: 13 OK.
- Instalação limpa do `.tar.gz` final em pasta nova: responde 0.3.19,
  home 200, APK 1.0.7 servido 200.
- Typecheck limpo; build de produção limpo (`npm run pacote`),
  build 0.3.19-20261229191758-bcf4b287, APK 1.0.7 dentro.

## Não provado nesta rodada

- Tecla Espaço e conferência no caixa real do Lucas: prova foi
  código + testes; conferir na cozinha e numa mesa paga pelo garçom.
