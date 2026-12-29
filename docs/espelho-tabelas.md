# Espelho em tabelas e restauração por tabelas (lado CodariaFood)

Tudo do restaurante fica gravado no banco dedicado em tabelas de verdade,
inclusive o estado operacional em andamento: mesa aberta, comanda, pedido
sendo preparado, turno aberto. O snapshot completo continua existindo como
reserva. Dado antigo nunca é apagado automaticamente.

## Emissor (caixa → CRM)

- Item novo na mesma fila e na mesma rota `POST /sincronia/enviar`:
  tipo `espelho`, chave `espelho:{instalacao}:{sequencia}`, conteúdo
  `{ versao_estrutura: 2, sequencia, gerado_em, tabelas: { <origem>: { linhas, excluidos } } }`.
- 15 tabelas espelhadas: `usuarios`, `areas`, `categorias`, `itens`,
  `comandas`, `mesas`, `turnos_caixa`, `pedidos`, `pedido_itens`,
  `pagamentos`, `pagamentos_formas`, `movimentacoes_caixa`, `repasses_pagos`,
  `despesas`, `eventos` (sem os eventos internos `sincronia%`).
- Lista branca de colunas. Login da equipe sobe com `pin_hash`/`senha_hash`
  (hash, nunca texto) para a restauração devolver a credencial funcionando.
  Nunca sobem: `token_hash` de comanda/tablet, falhas/bloqueio de login,
  `configuracoes` (mistura segredo com preferência), chave de sincronia,
  senha mestre.
- Incremental por hash: tabela local `sincronia_espelho_estado`
  (`CREATE TABLE IF NOT EXISTS`, aditiva) guarda o hash da última linha que o
  CRM aceitou. Só linha nova/mudada entra no lote; linha que sumiu entra em
  `excluidos`. Teto de 500 linhas+exclusões por lote; lote cheio aceito agenda
  o próximo em 3s, então o backfill inicial drena sem esperar o ciclo.
- O estado local só avança quando o CRM aceita a chave do lote. Reenvio é
  inofensivo (upsert do lado do CRM).
- O espelho vai em envio separado dos eventos/snapshot: falha dele fica na
  fila, aparece em `sincronia.espelho_erro` na tela Cópia na nuvem e gera log
  `espelho_falhou`, sem derrubar eventos nem snapshot.

## Delay com internet

- Ação que muda a operação (PDV, garçom, cozinha, tablet self-service):
  sincronia agendada com debounce de **2,5s** após a última ação, sem travar
  quem clicou. Delay típico ação → banco dedicado: 2,5s + tempo do POST
  (timeout de 10s).
- Reserva: ciclo a cada **60s** e primeira rodada **15s** após subir.
- Sem internet: tudo fica na fila local e sobe quando a conexão volta.

## Restauração por tabelas (principal)

Botão **Restaurar das tabelas** em Configurações → Só a Codaria → Cópia na
nuvem (senha mestre, como as outras restaurações). **Restaurar cópia completa
(reserva)** continua sendo o snapshot.

1. `GET /sincronia/espelho?instalacao=<atual>` no CRM retorna
   `{ espelho: { instalacao, gerado_em, tabelas: { <origem>: { linhas: [{ id, ... }] } } } }`.
2. O `restauracao-pendente.db` nasce de cópia do banco atual: `configuracoes`,
   vínculo, chave e instalação deste caixa ficam; só as 15 tabelas espelhadas
   são substituídas.
3. Equipe volta com `pin_hash`/`senha_hash` e entra com a mesma credencial.
   O dono `origem_crm` é o do vínculo atual (login feito pelo CRM em terminal
   novo): se o espelho traz dono de outro login, a linha fica para o histórico
   sem acesso e sem `origem_crm`; o espelho nunca sobrescreve o dono atual.
4. Mesa aberta volta aberta, com comanda e itens do pedido. Token de comanda
   não sobe: o hash é regenerado com o segredo deste caixa (QR novo funciona,
   QR antigo não). Tablet vinculado é credencial local: revincular.
5. `PRAGMA foreign_key_check` confere o pendente antes de valer: tabela
   incompleta (lote ainda drenando) recusa a restauração sem alterar nada e
   aponta para aguardar ou usar a reserva.
6. Backup do banco atual é feito e a restauração vale ao reiniciar, igual ao
   snapshot. Com comanda aberta **neste** computador, a restauração é
   recusada: a nuvem nunca sobrescreve a operação em andamento daqui.
7. Depois de restaurar, o estado do espelho é zerado: o caixa manda tudo uma
   vez sob a instalação atual e o snapshot reserva é atualizado.

## FMEA curto

| Falha | Efeito | Controle |
|---|---|---|
| CRM recusa/derruba o item `espelho` | Tabelas atrasam | Envio separado; eventos/snapshot sobem; item fica na fila e tenta de novo; erro visível na tela e no log |
| Caixa cai no meio do lote | Lote parcial no dedicado | Estado local só avança com aceite da chave; reenvio idempotente por upsert |
| Restaurar com espelho ainda drenando (lote parcial) | Linha filha sem mãe | `foreign_key_check` recusa sem alterar nada; reserva é o snapshot |
| Restaurar por cima de operação em andamento neste caixa | Perda do movimento daqui | Recusa com mesa não livre; backup do atual antes de valer |
| Dono do espelho sobrescrever o dono do vínculo atual | Acesso errado/revogado voltando | Dono `origem_crm` atual vence; dono antigo fica sem acesso |
| Hash de credencial vazar em log/tela | Credencial exposta | Hash só viaja no item `espelho` autenticado; nunca em log, tela ou evento |
| Banco grande no primeiro envio | Lote gigante/timeout | Teto de 500 por lote com drenagem encadeada de 3s |
| Snapshot vazio de caixa novo sobrescrever a nuvem | Perda da cópia boa | Trava existente mantida: envio segurado até restaurar ou começar do zero |
| Exclusão no caixa | Linha some da leitura | Sobe em `excluidos`; no dedicado vira tombstone, sem apagar histórico |

## Teste

`npm run test:espelho` (depois do build): caixa A com equipe completa, mesa
aberta com pedido em andamento e pagamento gera o espelho; CRM simulado guarda
e devolve; caixa B novo restaura das tabelas e a equipe completa aparece,
mesa aberta volta aberta e o garçom entra com o mesmo PIN; falha do espelho
não derruba o snapshot; snapshot reserva continua restaurando no caixa C.
