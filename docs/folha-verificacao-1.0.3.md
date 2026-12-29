# Folha de verificação — CodariaFood 1.0.3

Data: 2026-12-29. Pacote: tirar o selo "Sem pagar de novo" ao lado
do valor na Assinatura e ajustar a tela de Assinatura no padrão da
restauração (Cópia na nuvem), maior, organizada dos lados, sem
rolagem e com alturas iguais — valendo para as demais janelas do dono.

## O que entrou

- Sistema **1.0.3** (build `1.0.3-20261229213303-aa286b8c`).
- Lista de cobranças: mensalidade com assinatura ativa mostra só o
  valor (ex.: R$ 200,00), sem o selo verde "Sem pagar de novo".
  Botão Pagar continua nas cobranças pagáveis.
- Assinatura refeita no padrão da Cópia na nuvem: janela larga
  (1240px), duas colunas de altura igual — esquerda com assinatura,
  plano, banco, vencimento e cobrança/pagamento; direita com
  cobranças pendentes e histórico paginados de 3 em 3 e
  implementação. Rodapé fixo com a conexão de cobrança e o botão
  Suporte Codaria; suporte abre abaixo, sem chave na operação normal.
- Todas as janelas do dono maiores: padrão 1180px (antes 860px),
  financeiras 1240px, formulários 980px. Corpo da janela sem
  rolagem no desktop; no celular (até 860px) a rolagem volta para
  caber na tela pequena.
- Alturas iguais nas listas: linha de cobrança 64px, linha de
  painel (caixa, pagamentos, repasse, despesas, relatórios) 52px,
  item de cópia na nuvem 64px.
- Demo abrindo direto no PIN rápido (correção da PR #35) incluída
  no pacote do caixa.
- App do garçom **1.1.0 (versionCode 11)** mantido, mesma chave de
  teste; nada mudou no mobile nesta versão.

## Verificações rodadas

- `scripts/testar-103.mjs`: 13 verificações OK.
- Typecheck limpo; build/pacote limpo e autossuficiente.
- Instalação limpa do `.tar.gz` final em pasta nova: responde
  1.0.3, home 200, ícone 200, `/api/apk-garcom?info=1` anuncia
  1.1.0 (version_code 11).
- `testar-fluxo.mjs`: aprovado contra a instalação limpa.
  `testar-mesa-vazia-garcom-pagamento.mjs`: aprovado em servidor
  limpo. `testar-cozinha-espaco.mjs`: 14 OK.
  `testar-config-interna.mjs`: aprovado.
  `testar-copia-nuvem-layout.mjs`: 9 OK.
  `testar-recuperacao-pos-atualizacao.mjs`: 13 OK.
  `testar-banco-novo.mjs`: aprovado.

## Não provado nesta rodada

- Layout novo da Assinatura e das janelas no caixa real do Lucas
  (resolução/zoom dele): prova foi código, pacote limpo e testes.
  Teste final: atualizar o caixa, abrir Assinatura e conferir sem
  rolagem, sem o selo e com as duas colunas; abrir Caixa,
  Pagamentos e uma configuração para conferir o tamanho novo.
- Ícone desktop com fundo branco continua como estava; Lucas disse
  que vê isso depois.
- Chave do APK continua a de teste; definitiva antes de vender.
