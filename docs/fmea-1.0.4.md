# FMEA 1.0.4 — plano da auditoria 1.0.3

Verificação teórica antes de cada pacote (pre-mortem), modificação, teste de
qualidade e processo no fluxo real, folha completa antes de publicar.
Regra: nunca apagar dados antigos automaticamente.

| Pacote | Falha antecipada | Mitigação |
|---|---|---|
| 1 segredo/remover/checkout | Gerador volta a embutir segredo; remover apaga dado; checkout legado fecha sem pagamento ou quebra garçom aguardando caixa | Gerador barra segredo; script perigoso fora do pacote; sem formas só mesa vazia total zero, com itens grava pagamento |
| 2 restauração tabelas+config | Coluna ausente vira null em NOT NULL; config com segredo sobe; snapshot restaurado não reenvia espelho | Omitir coluna ausente/null em NOT NULL com padrão; config só chaves seguras; zerar estado do espelho na restauração |
| 3 atualização rollback | Troca parcial, build novo não sobe, caixa fora do ar | Journal, backup anterior, health check, rollback automático, recuperação na abertura |
| 4 sessão renovável | Bearer fixo expira em uso; logout não revoga; renovar eternamente sem limite | Renovação deslizante com teto, revogação no logout/troca de senha |
| 5 travamento/config | estado() pesado congela terminais; polling sobrescreve edição; salvar metade | Sem scrypt em massa, índices/limites, transação, edição protegida |
| Médios | Ícone branco, resíduos desinstalador, firewall amplo, QR sem expiração | Correções pontuais com teste de processo |

Folha: `docs/folha-verificacao-1.0.4.md`.
