# Cenários de conexão — o que acontece em cada caso

Regra de ouro: **pedido confirmado nunca some, nunca duplica e nunca finge que chegou na cozinha.**
Se ainda não chegou, a tela diz isso com todas as letras e o pedido fica guardado até enviar.

Quem conversa com quem:

- Celular do garçom, ponto fixo, tablet da mesa e tela da cozinha falam com o **caixa (PDV) pela rede local** (Wi-Fi do estabelecimento). É o caixa que guarda tudo no banco local dele.
- **Internet não participa da operação.** Internet só serve para a cópia na nuvem (sincronia com o CRM, se ligada), cobrança da mensalidade e login do dono vindo do CRM. Sem internet, o restaurante opera igual.

---

## a) Com internet e com rede local (dia normal)

- **Garçom:** abre mesa, lança pedido, confirma. O pedido cai na cozinha na hora, com som.
- **Cozinha:** vê o pedido novo na fila, inicia preparo, finaliza; o garçom é avisado que ficou pronto.
- **Caixa:** vê tudo em tempo real: mesas, pedidos, totais, checkout.
- **Tablet self-service:** cliente abre a mesa com nome e telefone, pede, a cozinha recebe identificado como self-service.
- **Onde fica guardado:** no banco local do caixa. Com a cópia na nuvem ligada, eventos e cópia do banco sobem para o CRM em segundo plano.
- **Nunca pode acontecer:** nada de especial — é o fluxo normal.

## b) Sem internet, com rede local (caiu a internet do bairro)

- **Garçom:** trabalha normal. Abrir mesa, pedir, entregar: tudo funciona.
- **Cozinha:** normal, recebe e finaliza pedidos.
- **Caixa:** normal. Checkout e pagamento no balcão funcionam.
- **Tablet self-service:** normal.
- **Onde fica guardado:** no banco local do caixa. A cópia na nuvem fica **na fila do caixa** e sobe sozinha quando a internet voltar (tentativa a cada minuto), sem duplicar.
- **Quando a internet volta:** a fila da nuvem esvazia sozinha. Ninguém precisa fazer nada.
- **Nunca pode acontecer:** a operação parar por falta de internet; a cópia na nuvem duplicar dado.

## c) Sem rede local no celular do garçom (Wi-Fi caiu ou garçom saiu do alcance)

- **Garçom:** a tela mostra o aviso vermelho **"Sem conexão com o caixa"**. Ele continua atendendo:
  - Mesa já aberta: monta e confirma o pedido; o pedido fica **guardado no aparelho**, com faixa amarela "aguardando envio — a cozinha ainda não recebeu", mostrando itens e horário.
  - Mesa livre: abre a mesa no aparelho (fica marcada como aberta na tela dele) e já lança o pedido; abertura e pedido ficam na fila, nessa ordem.
- **Cozinha:** **não vê** esses pedidos ainda — e o garçom sabe disso pelo aviso. Se o prato é urgente, ele avisa a cozinha de boca, como sempre foi.
- **Caixa:** não vê a abertura nem o pedido até o celular voltar para a rede.
- **Onde fica guardado:** na fila do aparelho do garçom (por usuário; no ponto fixo, o pedido guarda o login de quem lançou, **sem a senha** — ao enviar, o sistema pede a senha de novo).
- **Quando a rede volta:** sincroniza sozinho em segundos (ou pelo botão "Tentar enviar agora"), **sem duplicar**: cada pedido tem um código próprio e o caixa reconhece reenvio. O horário original do lançamento é mantido.
  - Se a mesa **fechou no meio-tempo** (checkout, limpeza ou livre) ou o item saiu do cardápio/acabou o estoque: o pedido **não some nem entra escondido** — cai para **decisão do caixa**, com faixa vermelha no PDV mostrando mesa, itens, horário, garçom e motivo. O caixa aprova (lança e reabre a comanda se precisar, cozinha recebe) ou descarta com registro. O garçom é avisado na tela que foi para decisão do caixa.
- **Tablet self-service sem rede:** mesma regra — pedido guardado no tablet com aviso claro ao cliente de que **ainda não confirmou**; envia sozinho quando voltar; conflito vai para decisão do caixa.
- **Nunca pode acontecer:** perder o pedido; duplicar na cozinha; a tela fingir que a cozinha recebeu; descartar sem o caixa decidir.

## d) Caixa sem internet, mas com rede local

É o cenário **b** visto do caixa: operação 100% normal para garçom, cozinha, tablet e PDV.
Só a cópia na nuvem e a cobrança online esperam a internet voltar, em fila, sem travar nada e sem duplicar.

## e) Cozinha desconectada (tela da cozinha caiu da rede)

- **Cozinha:** a tela mostra **"Sem conexão com o caixa"** e avisa que a fila pode estar desatualizada. Iniciar preparo/finalizar **não confirma** enquanto estiver desconectada — o sistema não finge que confirmou.
- **Garçom:** lança pedidos normalmente (a rede dele está ok); os pedidos ficam guardados no caixa esperando a cozinha voltar. "Pronto" só chega quando a cozinha finalizar de verdade.
- **Caixa:** vê os pedidos acumulando na fila da cozinha e sabe que a tela de lá está fora pelo aviso dos pedidos parados.
- **Onde fica guardado:** no banco local do caixa, na fila da cozinha.
- **Quando volta:** a tela recarrega sozinha com todos os pedidos que chegaram no meio-tempo, na ordem, com o tempo de espera real.
- **Nunca pode acontecer:** pedido sumir porque a cozinha estava fora; preparo/finalização fingirem que foram registrados.

## f) Caixa desligado ou PC travado

- **Garçom:** aviso "Sem conexão com o caixa". Pedidos e aberturas ficam **guardados no aparelho** (cenário c). Ninguém recebe nada até o caixa religar.
- **Cozinha:** tela desconectada, fila congelada no último estado, com aviso.
- **Tablet:** pedidos guardados no tablet com aviso ao cliente.
- **Caixa:** ao religar, o sistema volta com tudo que estava guardado no banco local — mesa aberta continua aberta, pedido em preparo continua em preparo. Banco que já existe **nunca é zerado** ao reiniciar.
- **Quando volta:** celulares e tablets sincronizam as filas sozinhos, sem duplicar; conflito de mesa fechada vai para decisão do caixa.
- **Nunca pode acontecer:** perder o que já estava no caixa; duplicar o que estava na fila dos aparelhos; zerar mesa aberta ao reiniciar.

## g) Internet volta depois de queda

- A fila da cópia na nuvem (eventos + cópia do banco) sobe sozinha, na ordem, sem duplicar.
- Assinatura/mensalidade conferem de novo com o CRM.
- Operação local nem percebe: já estava funcionando.

## h) Rede local volta depois de queda

- Celular do garçom, ponto fixo e tablets enviam as filas sozinhos em segundos.
- Cada pedido mantém o **horário original** e o **código anti-duplicação**: reenviar nunca cria pedido dobrado.
- Pedido cuja mesa fechou no meio-tempo cai para **decisão do caixa** (aprovar ou descartar com registro), nunca some.
- Cozinha recebe os pedidos sincronizados com som, como pedido novo.

## i) Servidor local do caixa demorou (no próprio notebook do caixa)

- **Caixa em `localhost`:** salvar pessoa da equipe, item ou configuração pode demorar se o servidor local estiver ocupado, reiniciando ou atualizando. Isso **não é falta de internet nem de Wi-Fi** e a tela não deve dizer que é: ela avisa que o servidor local demorou/não respondeu e manda aguardar e conferir a lista antes de tentar de novo.
- Ações administrativas esperam até 30 segundos (acima do tempo que o banco local pode esperar por uma escrita). Se mesmo assim a resposta não vier ao salvar uma pessoa, o sistema **confere a lista de Equipe antes de declarar falha**: se a pessoa já foi criada, mostra como salva e não duplica; se não apareceu, manda conferir a lista antes de repetir.
- Pedido do garçom continua com espera curta para cair na fila offline rápido; a espera maior é só do administrativo.
- Um erro isolado da conexão de avisos em tempo real não marca "sem conexão" na hora: o sistema espera um instante e confirma consultando o caixa; só marca se a consulta também falhar.
- **Chave do caixa e senha mestra:** o dono não gera chave. No primeiro acesso com o login do CRM, ao trocar a senha inicial, o CRM devolve a chave do caixa e o sistema grava sozinho, valendo para a cópia na nuvem e para a cobrança da Assinatura. A senha mestra da Codaria é outra senha, local deste caixa, só para a Codaria alterar essa conexão e restaurar cópia; não é a senha do dono nem a do CRM.

---

## Modalidades e quem entra onde

Inclusos na mensalidade, sem cobrança a mais: **PDV/caixa, garçom mobile, ponto fixo e cozinha**.
Cobrança a mais: só o **self-service** (tablet por mesa), como módulo adicional configurado no CRM.

O **tipo do login define a tela** que abre, sempre pela mesma tela de login, sem card separado:

| Login | Abre | Não abre |
|---|---|---|
| Dono | Tudo: operação, financeiro, cardápio, equipe, configurações | — |
| Caixa (recepcionista) | PDV/caixa e operação | Configurações do dono, financeiro completo |
| Garçom mobile | Mesas e pedidos no celular dele | Caixa, cozinha, configurações |
| Ponto fixo (login de garçom marcado como ponto fixo pelo dono, com o ponto fixo ligado nas configurações) | Painel compartilhado para todos os garçons; cada um se identifica com o próprio usuário e senha ao confirmar/entregar | Caixa, cozinha, configurações |
| Cozinha (terminal da cozinha) | Só a fila da cozinha: preparar e finalizar | Caixa, mesas, configurações |
| Tablet da mesa (self-service) | Só o cardápio daquela mesa | Outras mesas, caixa, configurações; sair só com login da equipe |

PIN rápido é só do modo demonstração. Em produção, todo mundo entra com usuário e senha próprios — inclusive no ponto fixo e na cozinha.

## Self-service (tablet na mesa)

- Dono liga/desliga em Configurações → Self-service. Só funciona com o **módulo self-service ativo na assinatura** (adicional no CRM); desligado ou sem módulo, o tablet mostra o motivo e nada muda no fluxo atual.
- Dono vincula o tablet a uma mesa em Configurações → Self-service → Vincular tablet, e abre o endereço gerado no tablet uma única vez.
- Cliente abre a mesa no tablet com **nome e telefone obrigatórios** e vai direto ao cardápio. Nome e telefone ficam na comanda, visíveis no PDV.
- Pedido confirmado cai na cozinha e na comanda igual ao do garçom, identificado como **self-service**. Cliente não cancela item já enviado, não altera preço (preço vem do cardápio do caixa) e não paga pelo tablet.
- Botões **Chamar garçom** (aviso no PDV/garçom, limpa ao atender) e **Pedir a conta e fechar**: ao fechar, o tablet manda o cliente **pagar no PDV**; no PDV a mesa **pisca vermelho/azul com alarme sonoro** até o caixa concluir o pagamento ou reabrir a mesa.
- Sem rede local: pedido fica em fila no tablet com aviso claro de que ainda não confirmou (cenário c).
