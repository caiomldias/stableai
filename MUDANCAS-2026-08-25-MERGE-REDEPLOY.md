# Mudanças — Merge e redeploy

## Entrega

- PR #2 mergeada na branch `main`.
- Merge commit: `ebecf4269e52e55c39d73f177a67c46ba073843a`.
- LICENSE, CI, screenshot, README técnico, higiene do repositório e CSP passaram a estar na `main`.

## Deploy

- Plataforma: Cloudflare Workers via OpenNext.
- URL: <https://app.stableai.workers.dev>
- Versão publicada: `b3d64dc0-f938-4a3c-8daa-8a7c9120e1db`.
- Cron diário: `0 9 * * *`.

## Verificação

- HTTP 200 confirmado na aplicação publicada.
- CSP confirmada no response header.
- HSTS, Referrer Policy e `X-Content-Type-Options` confirmados.
- Build e upload de assets concluídos sem erro.

## Regra para as próximas tarefas

Cada tarefa executada neste projeto deverá gerar um arquivo Markdown separado com:

1. resumo das alterações;
2. arquivos ou áreas afetadas;
3. validações executadas;
4. pendências ou observações.

O arquivo será enviado na resposta final por meio de um link para o caminho local.
