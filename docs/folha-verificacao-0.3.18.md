# Folha de verificação — CodariaFood 0.3.18

Data: 2026-12-29. Pacote: recuperação pós-atualização sem forçar
fechamento (banner servidor sem resposta + F5 na tela sem conexão) e
painel de pagamento do garçom cortado no celular (Mesa 10) e primeiro uso
pedindo nome do estabelecimento logo após restaurar a cópia completa
(reserva), antes de reiniciar.

## Causas (5 Porquês resumido)

- Pós-atualização: no Linux o atualizador roda numa unidade transitória
  do systemd e subia o servidor novo como processo solto dentro do grupo
  dele. O servidor novo respondia (tela mostrava "atualizado"), o
  atualizador terminava e o systemd encerrava o grupo inteiro — servidor
  caía segundos depois, banner "servidor local não respondeu" e o F5
  caía na tela estática sem conexão, que só tinha botão manual. Só
  voltava forçando fechar e abrir pelo atalho/serviço.
- Pagamento do garçom: o painel reaproveitava a classe da lista de
  pedidos (`modal-pedidos`, altura máxima de 18–22% da tela) e o
  cardápio continuava ocupando o modal; as formas de pagamento ficavam
  numa faixa cortada no rodapé.

## Correções

- Cópia na nuvem sem rolagem, no modelo aprovado: configuração à
  esquerda, cópias à direita paginadas de 4 em 4, ações no rodapé.
  Chave de acesso e senha mestre fora da operação normal: só aparecem
  no Suporte Codaria, liberado conferindo a senha mestre no servidor
  (sem senha mestre definida, o suporte abre para criar a primeira).

- Restauração não pede primeiro uso: ao baixar a cópia completa
  (reserva) ou restaurar das tabelas, o banco pendente já nasce com
  `primeiro_uso_concluido=sim` (nome e configurações vêm da cópia) e,
  enquanto a restauração espera o reinício, o estado avisa
  `restauracao_pendente` e a tela não abre o Bem-vindo passo 1.

- Servidor novo sobe pelo `codariafood.service` quando o serviço aponta
  para esta instalação (Restart=on-failure, fora do grupo do
  atualizador); sem serviço, em unidade systemd própria. Atalho de
  abertura faz o mesmo. Supervisor que desiste sai com código de erro
  para o systemd reiniciar.
- Banner de servidor sem resposta reconfere a cada 2s e some sozinho
  quando o caixa voltar, sem F5, sem fechar e sem pedir login; a volta
  registra `conexao_recuperada` (com segundos sem resposta) nos logs do
  Admin Food.
- Tela sem conexão do PWA procura o caixa sozinha a cada poucos
  segundos e entra quando ele responder; F5 com servidor reiniciando
  espera no máximo 8s e cai nessa recuperação, sem pendurar.
- Painel de pagamento do garçom com altura própria (ocupa a altura
  livre do modal, rola por dentro só se precisar), cardápio sai da tela
  enquanto paga, formas em grade 2×2 no celular e 4 colunas em tela
  maior, valores e ações sem corte.

## Verificações rodadas (fluxo real, pacote final em pasta nova)

- `scripts/testar-recuperacao-pos-atualizacao.mjs`: 13 verificações OK
  (plano de subida Linux serviço/unidade própria/Windows, tela offline
  automática, timeout do F5, banner 2s + log, painel sem faixa cortada,
  formas 2×2, cardápio fora durante o pagamento).
- Instalação limpa do `.tar.gz` final em pasta nova, sem node_modules
  prévio: servidor responde 0.3.18, home 200, APK 1.0.7 servido (200),
  CSS do painel de pagamento dentro do pacote.
- `scripts/testar-fluxo.mjs`: 460 verificações OK.
- `scripts/testar-mesa-vazia-garcom-pagamento.mjs`: 52 OK (banco demo
  zerado).
- `scripts/testar-config-interna.mjs`: 53 OK.
- `scripts/testar-banco-novo.mjs`: OK.
- `scripts/testar-restauracao-troca-pc.mjs`: OK, incluindo estado
  avisando restauração pendente antes de reiniciar (sem Bem-vindo) e,
  depois, nome/configurações da cópia com primeiro uso concluído.
- `scripts/testar-espelho-tabelas.mjs`: OK, restauração das tabelas e
  snapshot reserva sem pedir primeiro uso de novo.
- `scripts/testar-copia-nuvem-layout.mjs`: 9 verificações OK (sem
  rolagem, 4 cópias por página, chave/senha só no suporte liberado).
- Typecheck limpo; build de produção limpo (`npm run pacote`),
  build 0.3.18-20261229190038-d07e0217, APK 1.0.7 dentro.

## Não provado nesta rodada

- Atualização real no caixa Linux do Lucas com systemd (aqui não há o
  serviço dele): prova é o plano de subida testado + código; o teste
  final é atualizar e dar F5 no caixa dele sem forçar fechamento.
- Painel de pagamento em aparelho real: sem navegador headless neste
  ambiente, prova foi CSS/estrutura + pacote; conferir no celular dele
  na Mesa 10.
