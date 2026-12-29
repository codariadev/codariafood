# Log em tempo real (caixa e app do garçom)

O CodariaFood registra erros e avisos técnicos do caixa e do app do garçom e envia para o CRM quase na hora, para o suporte enxergar o problema sem pedir print ao restaurante. Log nunca quebra a operação: se qualquer parte do registro ou do envio falhar, o sistema segue operando igual.

## O que é enviado

- Evento `caixa_iniciado` (info) a cada subida do servidor e `caixa_vinculado` (info) quando o vínculo com o CRM é gravado: são a prova de vida do canal. Admin vazio depois de reiniciar o caixa vinculado significa canal quebrado, não caixa saudável.
- Erros de rota do servidor do caixa (tipo `erro_rota`), só com caminho da rota (sem parâmetros), método e código de correlação (`digest`) quando existe.
- Falhas de sincronia com o CRM (`sincronia_falhou`, `sincronia_sem_vinculo`), com repetição limitada para não virar spam.
- Falhas de verificação e de aplicação de atualização (`atualizacao_verificacao_falhou`, `atualizacao_falhou`, `atualizacao_sem_atualizador`).
- Diagnóstico de conexão do app do garçom (descoberta automática e tentativas de conexão), entregue ao caixa quando o app consegue conectar e repassado ao CRM junto com os logs do caixa.

Cada evento leva: identificador único, data/hora, nível (`erro`, `aviso` ou `info`), origem (`caixa` ou `garcom`), tipo curto, mensagem curta e um contexto pequeno. O lote também informa a instalação, a versão e o build do caixa.

## O que nunca é enviado

- Senha, PIN, chave do caixa, token, cabeçalho de autorização, cookie ou sessão: chaves de contexto com esses nomes são removidas e trechos com esse formato na mensagem são mascarados antes de gravar e de novo antes de enviar.
- CPF/CNPJ e sequências que parecem documento ou segredo longo.
- Corpo de requisição, cabeçalhos, dados de clientes, pedidos, valores ou qualquer dado da operação.
- Endereço completo com credencial ou string de conexão de banco.

A mensagem é cortada em 500 caracteres e o contexto serializado em 2000 caracteres.

## Fila offline no caixa

Os eventos ficam numa fila local (`logs_fila`, no mesmo banco SQLite do caixa) até o CRM confirmar o recebimento:

- Ao registrar um evento, o envio é agendado com espera curta (cerca de 2 segundos), para juntar eventos próximos num lote só.
- Também há envio periódico a cada 60 segundos e uma tentativa na subida do servidor.
- Só envia se o caixa estiver vinculado ao CRM (endereço válido e chave do caixa gravados). Sem vínculo, os eventos ficam na fila e o motivo fica registrado em `data/codariafood.log`; ao vincular, a fila é enviada na hora.
- Falha de envio (CRM fora, chave recusada, instalação de outro contrato) também fica em `data/codariafood.log` com o status e o motivo devolvido pelo CRM, sem repetir a mesma linha por 30 minutos. O dono confere pendentes, vínculo, último envio e último erro no campo `logs_remotos` de `GET /api/estado` (só papel dono).
- Sem internet ou com o CRM fora do ar, os eventos continuam na fila e o envio tenta de novo com espera crescente (backoff, até 5 minutos). Só saem da fila os eventos que o CRM confirmou em `aceitos`.
- A fila tem teto de 1000 eventos: ao passar, os mais antigos de nível `info` saem primeiro, depois `aviso`, e só por último `erro`.

Contrato com o CRM: `POST {endereço do CRM}/sincronia/logs`, com `Authorization: Bearer <chave do caixa>` e corpo `{ instalacao, versao, build, eventos: [{ id, criado_em, nivel, origem, tipo, mensagem, contexto }] }`. A resposta é `{ aceitos: [ids] }`.

## Diagnóstico do app do garçom

O app guarda no próprio aparelho as últimas 50 tentativas de conexão: procura automática (quantos caixas achou, quantos broadcasts enviou, quantos pacotes recebeu, erro do plugin) e conexão manual/automática/salva (endereço tentado só como host:porta, resultado, motivo — timeout, sem resposta, HTTP com status, ou resposta que não é CodariaFood —, versão do caixa quando responde e versão do app).

- A conferência do endereço tem timeout de 4 segundos e a tela mostra o motivo específico da falha, não um erro genérico.
- Ao conectar com sucesso, o app envia os diagnósticos pendentes para `POST {caixa}/api/logs-garcom` antes de entrar; se esse envio falhar, a entrada não trava e os pendentes tentam de novo na próxima conexão.
- Na tela de conexão há o botão **Copiar diagnóstico** (e **Compartilhar diagnóstico** quando o aparelho oferece), com texto legível e sem senhas, para enviar ao suporte mesmo quando o app nunca conseguiu conectar.
- A rota `/api/logs-garcom` do caixa não exige login (o app ainda não entrou), mas limita tamanho (64 KB), quantidade (50 eventos) e frequência por IP, força a origem `garcom` e sanitiza tudo de novo antes de enfileirar.

## Portas e firewall (descoberta do caixa)

O caixa precisa ser alcançado pelos aparelhos da rede local do restaurante:

- **TCP 3100**: sistema (garçom, cozinha e outros aparelhos abrem `http://IP-DO-CAIXA:3100`).
- **UDP 3101**: descoberta automática. O caixa anuncia presença nessa porta e responde à procura do app do garçom; sem ela, o app não encontra o caixa sozinho e só sobra o endereço manual.

No Windows, o instalador libera as duas portas no firewall **só para a rede local** (`RemoteAddress LocalSubnet`) nos perfis **Domain, Private e Public**. O perfil Public entra porque muita rede de restaurante fica marcada como pública no Windows (é o padrão ao conectar num Wi-Fi novo); liberando só no Private, o celular não alcança o caixa mesmo com tudo certo no sistema — mas a origem continua restrita à sub-rede local. No Linux, ufw/firewalld liberam só das faixas privadas/link-local; se pedirem senha e não der para conferir, o caixa registra que não liberou e mostra o comando exato. Além do instalador, o caixa confere e reaplica as duas regras a cada abertura e logo após cada atualização pelo sistema (`scripts/firewall.mjs`), porque a atualização silenciosa troca os arquivos sem rodar o instalador — instalação feita por instalador antigo, que só liberava a 3100 no perfil Private e não tinha a 3101, se corrige sozinha ao abrir a versão nova. Se o Windows negar a alteração por falta de administrador, o caixa registra em `data/codariafood.log` e `data/firewall-status.json` e segue operando; abrir o atalho/instalador como administrador uma vez resolve.

No Linux, se houver `ufw` ou `firewalld` ativos, o instalador tenta liberar as mesmas portas sem pedir senha no meio do caminho; se não conseguir, ele avisa o comando manual. Sem firewall ativo, nada é alterado.

Se o app não encontrar o caixa: confira se o celular está no Wi-Fi do restaurante (não nos dados móveis nem em rede de visitante isolada), se o sistema está aberto no caixa, e toque em **Copiar diagnóstico** para enviar as tentativas ao suporte.
