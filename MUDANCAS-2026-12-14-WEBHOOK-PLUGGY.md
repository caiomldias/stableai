# StableAI — reforço do webhook Pluggy

## O que foi alterado

- `app/api/pluggy/webhook/route.ts`: além do cabeçalho `Authorization: Bearer PLUGGY_WEBHOOK_SECRET`, o webhook agora recusa (401) eventos cujo `clientId` não seja o `PLUGGY_CLIENT_ID` da aplicação.
- Quando `PLUGGY_WEBHOOK_SIGNING_SECRET` estiver configurado, o webhook exige `X-Pluggy-Signature` válida (HMAC-SHA256 de `t.corpo`, até 5 minutos de idade, comparação em tempo constante).
- `lib/pluggy-webhook.ts`: função de verificação da assinatura.
- `tests/pluggy-webhook.test.ts`: testes de assinatura válida, corpo alterado, chave errada, assinatura antiga, cabeçalho malformado e `clientId` de outra aplicação.

## Configuração

1. Pluggy Dashboard > Applications > Configure > Webhooks: URL `https://app.stableai.workers.dev/api/pluggy/webhook`, cabeçalho `Authorization` com `Bearer` + o valor de `PLUGGY_WEBHOOK_SECRET`.
2. No mesmo lugar, gere o segredo de assinatura e salve-o como Secret `PLUGGY_WEBHOOK_SIGNING_SECRET` no Worker.

Se um evento for recusado, a sincronização diária do cron continua atualizando os dados.

## Validações

- `npm run typecheck` — passou.
- `npm test` — passou: 11 arquivos, 41 testes.
- `npm run lint` — passou.
