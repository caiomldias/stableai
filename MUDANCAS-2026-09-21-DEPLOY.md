# StableAI — deploy no Cloudflare

Data: 21/09/2026

## Publicação

- Comando executado: `npm run deploy`
- Worker: `app`
- URL pública: https://app.stableai.workers.dev
- Versão Cloudflare: `7a35897f-d52f-429b-b10b-727b04059aa4`
- Cron publicado: `0 9 * * *`
- Conta Cloudflare: StableAI (`70ae5142e3ac5a00cabbc2f615f2f145`)

## Ajuste necessário para o deploy

O OpenNext importa `esbuild` durante o bundle, mas a dependência não estava disponível no nível do projeto após a atualização das dependências. Foi adicionado `esbuild@0.28.1` em `devDependencies`, compatível com o Vite/Vitest atual e sem vulnerabilidades no `npm audit`.

## Smoke tests pós-deploy

- `GET /`: **200**, HTML da aplicação StableAI.
- `GET /api/finance` sem sessão: **401**, sem acesso anônimo aos dados.
- Headers observados: HSTS, CSP com nonce/strict-dynamic, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, Referrer-Policy e Permissions-Policy.
- CSP de produção não contém `api.openai.com`; a chamada da IA permanece server-side.

O deploy foi feito no endereço `workers.dev`. Nenhum domínio personalizado ou configuração de secrets foi alterado nesta execução.
