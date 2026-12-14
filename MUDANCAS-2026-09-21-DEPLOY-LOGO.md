# StableAI — deploy do logo

## Publicação

- Destino: Cloudflare Workers
- URL: https://app.stableai.workers.dev/
- Build OpenNext: concluído
- Upload de assets: concluído, incluindo `stableai-logo-board.png`

## Verificação pública

- `GET /` respondeu `HTTP/2 200`.
- A página retornou o título `StableAI`.
- `GET /stableai-logo-board.png` respondeu `200 image/png`.

## Checks antes do deploy

- `npm run typecheck` — passou.
- `npm run test` — passou: 7 arquivos, 19 testes.
- `npm run lint` — passou.
- `npm run build` — passou.
