# FMEA 1.0.4 — Pacote A (auditoria 1.0.3, itens 2, 5, 6, 7, 8, 9 + médios do núcleo)

Regra aplicada: FMEA teórico antes de alterar, modificar, testar no fluxo
real (servidor local com banco temporário), nunca apagar dados antigos,
código novo sem comentários. Escopo: segredo no `.env.example`, script de
remoção perigoso, checkout legado sem pagamento, sessão Bearer, `estado()`
pesado, configuração sobrescrita/sem transação, senha mestre ausente,
rate-limit com X-Forwarded-For forjável, QR da comanda sem expiração e com
origem controlada pelo cliente, cooldown, primeiro uso concluindo no 1º passo.

## FMEA antes (G × O × D)

| Modo de falha | Efeito | G | O | D | Risco | Causa |
|---|---|---:|---:|---:|---:|---|
| Segredo real no `.env.example` do pacote | Quem copia forja sessão/QR | 9 | 3 | 8 | 216 | Exemplo gerado com valor real, gerador não confere |
| `remover-codariafood.ps1` no pacote | Mata processo alheio, apaga dados sem confirmação | 10 | 3 | 7 | 210 | Script destrutivo distribuído como suporte |
| Checkout legado fecha mesa com itens sem gravar pagamento | Dinheiro some do caixa/repasse | 8 | 3 | 6 | 144 | `confirmar_checkout`/`checkout_mesa` dono só mudam estado |
| Sessão Bearer fixa vence em uso; logout não revoga | Dono/caixa/cozinha caem em 12h, garçom em 30d; token vazado vale até vencer | 7 | 7 | 3 | 147 | Renovação deslizante só no cookie; revogação só em memória e só cozinha derivada |
| `estado()` roda scrypt dos PINs padrão contra todos a cada chamada; `pedido_itens` inteiro | Todos os terminais congelam juntos, piora com histórico/equipe | 7 | 6 | 3 | 126 | Sem marca/cache de PIN padrão, consultas sem recorte nem índices |
| Polling/SSE sobrescreve config em edição; `salvar_config` sem transação | Campo reverte em 15s, dois terminais se sobrescrevem, grava metade antes do erro | 6 | 6 | 3 | 108 | Cliente aplica config do servidor por cima da edição e manda a config inteira; servidor grava chave a chave validando no caminho |
| Senha mestre ausente libera suporte/restauração | Só login do dono abre o sensível | 8 | 4 | 6 | 192 | `verificar_senha_mestre`/restaurar/começar do zero pulam a conferência sem hash |
| Rate-limit chaveado por X-Forwarded-For | Trocar o header zera o limite de login/PIN/senha mestre/comanda | 7 | 5 | 6 | 210 | Header controlado pelo cliente usado como identidade; mapa sem limpeza |
| QR da comanda sem expiração até o checkout; origem do QR vem do cliente | Link vazado acompanha a mesa por tempo indeterminado; QR pode apontar para site de terceiro | 6 | 4 | 6 | 144 | `expira_em` só no checkout; `corpo.origem` aceito sem bater com o host |
| Cooldown parece não aplicado | Dono configura espera/teto e não vê efeito na abertura | 4 | 6 | 5 | 120 | Regra só conta no repasse "quem abriu" e o rótulo promete bloqueio de abertura |
| Primeiro uso conclui no 1º passo | Nome salvo marca concluído e os passos restantes somem | 5 | 7 | 4 | 140 | Passo 0/1 gravam `primeiro_uso_concluido=sim`; `estado()` auto-conclui com nome ou item |

## Decisões de desenho (pré-mortem)

- Checkout: sem formas só fecha mesa vazia com total zero (volta livre, sem
  pagamento). Com total maior que zero, `checkout_mesa` do dono/recepção exige
  formas e grava pagamento + formas em transação, igual ao PDV.
  `confirmar_checkout` usa as formas já registradas pelo garçom (fluxo
  aguardando caixa não quebra) e grava; sem formas registradas, exige formas
  no corpo e, sem elas, recusa mantendo a mesa em checkout. Pagamento já
  gravado para a comanda não duplica. Total zero com pedidos grava pagamento
  zero `sem_pagamento` e vai para limpeza, para o histórico fechar.
- Sessão: todo token novo leva `jti` e versão de sessão do usuário
  (`usuarios.sessao_versao`). Renovação deslizante vale para Bearer e cookie:
  `/api/estado` e `/api/acoes` devolvem `sessao_token` quando o token passa da
  metade da vida (12h; garçom 30d) e o cliente troca o guardado. Logout grava
  o `jti` (ou o hash do token legado sem `jti`) em `sessoes_revogadas`, que
  sobrevive a reinício. Trocar PIN/senha ou desativar sobe a versão e derruba
  os tokens antigos daquele usuário; quem trocou a própria credencial recebe
  token novo na resposta para não cair. Token antigo continua válido até
  vencer após renovar, para requisições paralelas (polling, SSE, ação) não
  tomarem 401 na troca.
- `estado()`: marca persistente `usuarios.pin_padrao` (nula = conferir uma
  vez com scrypt e gravar; troca de PIN grava a marca direto). Itens só dos
  pedidos devolvidos, formas só dos pagamentos devolvidos, índices nas
  consultas quentes. Nada de apagar histórico para "aliviar".
- Config: servidor valida tudo antes e grava numa transação só. Cliente
  preserva campo editado e ainda não salvo quando o polling/SSE traz config
  nova, e ao salvar manda só o que mudou em relação ao servidor, para um
  terminal não sobrescrever o outro com valor velho.
- Senha mestre ausente não libera nada: suporte, restaurar e começar do zero
  exigem definir a senha mestre (mínimo 8) no mesmo pedido; a definição fica
  gravada e passa a proteger os próximos. Cliente pede a definição em vez de
  abrir direto.
- Rate-limit: X-Forwarded-For só é identidade com
  `CODARIAFOOD_PROXY_CONFIAVEL=1` (proxy próprio na frente). Sem isso, a chave
  é a origem local mais o identificador atacado (login, usuário da senha
  mestre, comanda, tablet), então rotacionar header não zera limite e um
  ataque a uma conta não trava as outras. Mapa poda janelas vencidas.
- QR: comanda nasce com validade (24h, `CODARIAFOOD_COMANDA_VALIDADE_SEGUNDOS`
  para teste) e regenerar renova; checkout mantém a expiração curta atual.
  Origem do QR só é aceita se bater com o host da requisição; senão o QR sai
  com o caminho da comanda neste caixa.
- Cooldown continua regra de repasse (não bloqueia abertura no salão cheio,
  que travaria a operação com o padrão de 5 min/6 mesas); rótulos passam a
  dizer que é espera/teto para a mesa contar no repasse de quem abriu.
- Primeiro uso só conclui no passo final ou no "Pular por agora" explícito;
  `estado()` não auto-conclui mais por nome/item (instalação antiga já é
  marcada na migração de abertura e restauração já marca concluído).

## Riscos da própria correção

| Risco novo | Mitigação |
|---|---|
| Coluna/tabela nova em banco restaurado antigo | `adicionarColuna` idempotente na abertura; marca nula recalcula uma vez |
| Dono troca a própria senha e cai | Resposta da ação devolve `sessao_token` novo e o cliente guarda |
| Terminal velho manda config inteira | Servidor continua aceitando; só grava o que veio, em transação |
| QR de mesa aberta há mais de 24h expira | Garçom regenera na tela; comanda legada sem validade ganha validade ao mostrar |
| Caixa atrás de proxy sem a variável nova | Limite vira por identificador, continua protegendo a conta |
| Checkout legado usado por cliente antigo sem formas | Erro claro pedindo formas/PDV, mesa não fecha sem pagamento |

## Depois (evidência)

Teste novo `scripts/testar-auditoria-a.mjs` contra servidor local real
(banco temporário, demo, sessão encurtada só em modo de teste):
**90 verificações OK**, cobrindo `.env.example` vazio e script de remoção
ausente, primeiro uso não concluindo no nome, `salvar_config` inválido sem
gravar metade, senha mestre ausente recusando suporte/restauração/começar do
zero e definindo no pedido, mesa vazia fechando sem formas, checkout legado
sem formas recusado e com formas gravando no financeiro, confirmar com
formas do garçom gravando com troco, confirmar sem formas registradas
recusado e com formas gravando, QR com origem de terceiro recusada,
validade vencendo sem checkout e regeneração voltando a abrir, `estado()`
do dono em 255ms com 20 mil itens históricos e 30 pessoas a mais, troca de
PIN derrubando a sessão antiga, Bearer renovando deslizando, logout
revogando na hora e rotação de X-Forwarded-For sem zerar o limite de login.
Trava do gerador provada à parte: `.env.example` preenchido faz
`gerar-pacote.mjs` sair com erro antes do build.

Regressão no fluxo real: `testar-fluxo.mjs` completo **461 verificações OK**
(helpers do teste passaram a adotar o cookie renovado igual ao cliente, o
checkout legado do teste passou a informar formas e a sessão antiga do
garçom passou a cair após a troca de senha), `testar-pagamento-garcom.mjs`
**52 OK**, `testar-config-interna.mjs` OK no standalone, `npm run build` OK
e `npm run typecheck` OK.

| Modo de falha | Risco antes | Depois | O que mudou |
|---|---:|---:|---|
| Segredo no `.env.example` | 216 | 18 | Exemplo vazio; gerador sai com erro se qualquer valor vier preenchido (rotacionar onde o segredo antigo foi usado continua pendente do Lucas) |
| Script de remoção no pacote | 210 | 10 | Arquivo apagado, README sem a referência, gerador recusa se voltar |
| Checkout sem pagamento | 144 | 24 | Sem formas só mesa vazia zero; com itens exige formas e grava em transação; confirmar usa formas do garçom |
| Sessão cai / logout não revoga | 147 | 21 | Bearer e cookie renovam deslizando (12h/30d garçom); logout revoga persistente; troca de credencial derruba sessões antigas |
| `estado()` pesado | 126 | 28 | Marca persistente de PIN padrão, itens/formas só do recorte devolvido, índices |
| Config sobrescrita/sem transação | 108 | 24 | Cliente preserva edição e manda só o diff; servidor valida tudo e grava numa transação |
| Senha mestre ausente libera | 192 | 32 | Sem hash não libera; definir no pedido grava e protege os próximos |
| Rate-limit XFF forjável | 210 | 35 | XFF só com proxy confiável declarado; chave por identificador atacado; mapa poda vencidos |
| QR sem expiração/origem do cliente | 144 | 36 | Validade de 24h renovável ao regenerar, expiração curta no checkout, origem só igual ao host |
| Cooldown não aplicado | 120 | 40 | Rótulos dizem que é regra de repasse de quem abriu, sem bloquear abertura |
| Primeiro uso conclui no 1º passo | 140 | 20 | Só passo final ou pular explícito conclui; `estado()` não auto-conclui |

Resíduos honestos: token antigo continua válido até vencer depois de
renovar (evita 401 em requisição paralela; logout e troca de credencial
derrubam na hora); SSE aberto com token velho reconecta pelo polling com o
token novo; caixa atrás de proxy precisa declarar
`CODARIAFOOD_PROXY_CONFIAVEL=1` para o limite voltar a ser por IP real;
configuração editada em dois terminais no mesmo campo ainda vale o último
salvar, mas um não sobrescreve mais os campos que o outro mudou.
