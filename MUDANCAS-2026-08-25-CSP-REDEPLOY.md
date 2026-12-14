# Mudanças — CSP em produção e redeploy

## Diagnóstico

- A PR #2 já estava mergeada na `main` com o commit `ebecf426`.
- A `main` remota contém a CSP correta, sem `api.openai.com` em `connect-src`.
- A resposta pública anterior também já estava correta; o novo deploy foi executado para confirmar a versão ativa no Cloudflare.

## Deploy

- Plataforma: Cloudflare Workers via OpenNext.
- URL: <https://app.stableai.workers.dev>
- Nova versão publicada: `49149c3f-7d1f-487f-b2d0-d3bce8b52ce9`.
- Cron mantido: `0 9 * * *`.

## Verificação externa

Com `curl -I https://app.stableai.workers.dev/`:

- HTTP 200 confirmado.
- `server: cloudflare` confirmado.
- `content-security-policy` confirmado.
- `connect-src` contém apenas:
  - `'self'`;
  - `https://*.supabase.co`;
  - `https://api.pluggy.ai`;
  - `https://connect.pluggy.ai`.
- Busca explícita por `api.openai.com` no header: ausente.
- HSTS, Referrer Policy e `X-Content-Type-Options` permanecem ativos.

## Observação importante

O texto `https://api.openai.com/v1/responses` ainda aparece em `app/api/assistant/route.ts` porque o servidor precisa chamar a OpenAI para gerar o instrutor financeiro. Essa chamada ocorre somente no Worker, nunca no navegador, e por isso não deve ser adicionada a `connect-src`.

## Resultado

A CSP em produção está bloqueando conexões diretas do navegador para `api.openai.com`. Se um navegador ainda mostrar o domínio em uma inspeção antiga, recarregue a página sem cache e confira o header da nova resposta; o Cloudflare está servindo a versão `49149c3f-7d1f-487f-b2d0-d3bce8b52ce9`.
