# Servidor da leitura de fichas por foto

Recebe a foto do app, pede a transcrição à IA e devolve o texto. Não guarda foto nem ficha.
**Ainda não está no ar.** Enquanto `aiEndpoint` for `null` em `app.config.json`, o app só mostra a importação por texto.

## Como o teto funciona
1. Antes de cada leitura, o servidor reserva o custo máximo possível dela (R$ 0,0315 na configuração atual).
2. Se a reserva passar do teto do mês ou do dia, a IA não é chamada.
3. Depois da resposta, a reserva é trocada pelo custo real. Se houver queda no meio, a reserva inteira continua contada.
4. Um único cofre faz as contas, uma por vez, então pedidos simultâneos não furam o teto.

Se o cofre falhar, a chave faltar ou o teto estiver inválido, o servidor não chama a IA.
Segunda trava, fora do código: usar crédito pré-pago na conta da IA, **com recarga automática desligada**.
Os preços em `wrangler.toml` precisam ser conferidos sempre que o modelo mudar.

## Colocar no ar (só com aprovação da responsável)
1. Criar a conta na Cloudflare (plano grátis) e a conta da IA, com crédito pré-pago.
2. Nesta pasta: `npm install`, `npx wrangler login`, `npx wrangler deploy`.
3. Guardar as chaves (nunca em arquivo do projeto): `npx wrangler secret put CHAVE_IA`, `SEGREDO` (texto aleatório longo) e `CHAVE_ADMIN` (24 caracteres ou mais).
4. Testar com fichas reais, trocar `LIGADO` para `"sim"` e publicar de novo.
5. Colocar o endereço do servidor em `aiEndpoint`, no `app.config.json`. A política de privacidade muda sozinha na geração do site.

Gasto do mês: `GET /gasto` com `Authorization: Bearer CHAVE_ADMIN`.
Desligar tudo na hora: `LIGADO = "nao"` e publicar de novo.

Testes, sem internet e sem chave: `npm test`.
