# Folha de verificação — CodariaFood 0.3.16

Rodada item a item em 29/12/2026, no pacote final
`0.3.16-20261229181245-cc9be26d` (APK do garçom 1.0.7), antes de publicar.
Marcado só o que foi provado no fluxo real local; o que depende de aparelho
real, Windows real ou CRM real fica como não provado nesta rodada.

## Dado e restauração
- [x] Nenhuma poda automática apaga dado antigo — `testar-restauracao-troca-pc` e `testar-config-interna` aprovados; backup pré-troca gerado e cópias antigas mantidas na troca simulada 0.3.16 → 0.3.17.
- [x] Caixa novo vinculado não envia cópia vazia antes de restaurar ou começar do zero — `testar-restauracao-troca-pc` aprovado.
- [x] Restauração permite escolher a cópia / caixa novo oferece restaurar antes do primeiro uso — `testar-restauracao-troca-pc` e `testar-espelho-tabelas` aprovados (CRM simulado).
- [x] Restauração preserva chave/instalação novas — `testar-restauracao-troca-pc` aprovado.
- [x] Atualização preserva `data` e `.env.local`; conjunto antigo sai inteiro — troca simulada com marcador em `data` preservado e arquivo obsoleto plantado removido.

## Atualização do caixa
- [x] Manifesto lido sem cache velho; versão nova aparece/agenda — agendamento provado com manifesto simulado 0.3.17: grava `atualizacao-agendada.json` e status `agendada`, sem baixar nada (sem pasta `.atualizacao`).
- [x] Antes de qualquer tela, procura atualização; havendo, baixa e aplica antes de abrir; sem atualização abre direto — tela de abertura no caixa, endpoint de abertura provado sem atualização (abre direto, segunda abertura não procura de novo) e troca completa provada com pacote simulado.
- [x] Atualização surgindo com o sistema aberto não baixa na hora; agenda para o próximo início e avisa que aplica na próxima abertura — provado no agendamento simulado e no texto do banner do dono.
- [x] Primeiro início pós-atualização envia os logs antes de abrir — marca consumida e log `primeiro_inicio_pos_atualizacao` na fila durável, provado na instalação limpa e na troca simulada.
- [x] Aplica na abertura com operação guardada, rollback se falhar — troca com backup prévio provada; download falho no teste de sincronia manteve o sistema na versão anterior respondendo.
- [ ] Tela recarrega sozinha depois da troca, sem F5 e sem cmd visível — lógica de recarga ao detectar o build novo implementada; não provado em navegador real nesta rodada.
- [ ] Encerrar fecha tudo sem reabrir; Sair só desloga — não exercitado nesta rodada.
- [ ] Versão visível desktop/mobile, zoom salvo, tela cheia — não exercitado visualmente nesta rodada; versão/build conferidos pela API (`/api/login`).

## App do garçom
- [ ] Descoberta automática/manual em aparelho real — não provado nesta rodada.
- [x] QR baixa `.apk` mesmo, nunca zip — `/api/apk-garcom?info=1` respondeu APK 1.0.7 (version_code 8) de dentro do pacote limpo.
- [ ] Layout sem corte no celular / safe-area — não provado em aparelho real nesta rodada.
- [x] Sem rede, pedido pendente e sobe sem duplicar — coberto por `testar-fluxo` e `testar-conexao-selfservice` aprovados (simulado).

## Operação
- [x] Login do dono e vínculo — `testar-conexao-selfservice` (PIN de fábrica barrado em produção, ponto fixo/mobile) e fluxo demo aprovados; vínculo com CRM real não provado nesta rodada.
- [x] Configuração inicial não volta nem duplica — `testar-banco-novo` aprovado (produção zerada, exemplo só no demo, reiniciar não semeia de novo).
- [x] Área de mesas só interna/externa; mesa aberta barra desligar — `testar-fluxo` aprovado (470 verificações).
- [ ] Avisos legíveis em desktop e celular — não conferido visualmente nesta rodada.
- [x] Sincronia e destino — `testar-atualizacao-sincronia` aprovado (pendência segura, sincroniza antes, sem pendência segue) e fluxo com destino simulado.
- [x] Logs para o Admin Food / falha registrada — fila durável de logs provada; envio ao CRM real não provado nesta rodada.

## Pacote e publicação
- [x] Pacote completo autossuficiente — zip limpo em pasta nova sem `node_modules` prévio: `node_modules/next` presente, servidor respondeu build esperado, home 200, APK 1.0.7. Causa da 0.3.15: `node_modules` linkado gerou standalone com link, que a cópia/compactação levou vazio; geração agora para com erro nesse caso e confere o tar.gz.
- [x] APK dentro do pacote conferido; gerar sem APK para com erro — geração conferiu APK 1.0.7 dentro do pacote.
- [x] README/docs atualizados no mesmo pacote — README e esta folha.
- [ ] Merge único para a main; manifesto e README apontando para a versão nova — passo de publicação, conferido depois do merge.
- [x] Enviar agora força cópia completa a cada toque — defeito achado nesta folha (snapshot velho na fila/sincronia de fundo segurava o forçado) e corrigido; fluxo completo aprovado depois da correção.
