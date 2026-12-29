# Folha de verificação 1.0.4 — plano da auditoria

FMEA antes: docs/fmea-1.0.4.md, docs/fmea-1.0.4-pacote-a.md, docs/fmea-1.0.4-pacote-b.md.
CRM: docs/fmea-food-restauracao-1.0.4.md no leads-crm.

- [x] Pacote 1 segredo/remover/checkout: .env.example vazio, gerador barra segredo e script perigoso, checkout legado grava pagamento (testar-auditoria-a)
- [x] Pacote 2 restauração tabelas+configurações: whitelist ativa/checkout_formas_json, configuracoes seguras no espelho v3, omitir null em NOT NULL, snapshot zera estado do espelho, integrity_check (CRM testar-espelho-restauracao verde)
- [x] Pacote 3 atualização rollback: journal, anterior guardada, health, rollback, .sh executáveis no tar (testar-auditoria-b 70 OK)
- [x] Pacote 4 sessão renovável: Bearer/cookie deslizantes, logout e troca de PIN revogam (testar-auditoria-a)
- [x] Pacote 5 travamento/config: estado sem scrypt em massa, salvar transacional, polling não sobrescreve edição
- [x] Médios: ícone ICO multi-tamanho, desinstaladores sem apagar dados, firewall só rede local, QR 24h, senha mestre, rate-limit, primeiro uso
- [x] Typecheck limpo
- [x] testar-auditoria-a 90 OK, testar-auditoria-b 70 OK
- [x] Instalação limpa do tar final em pasta nova: versao 1.0.4, home 200, instalar-linux.sh executável
- [x] Pacote autossuficiente conferido pelo gerador, APK garçom 1.1.0 dentro
- [ ] Windows/aparelho/rede reais do Lucas
- [ ] Restauração tabelas caixa 1.0.4 ↔ CRM real (após deploy CRM)
- [ ] Rotacionar segredo que estava no .env.example onde foi usado
