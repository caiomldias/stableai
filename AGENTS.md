<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# StableAI — assistente financeiro

App Next.js que reúne contas, gastos e metas do usuário. **É organizador, não
executor:** não faz PIX, não paga boletos e não executa ordens de investimento.
Qualquer pedido que mova dinheiro está fora do escopo do produto.

## Stack

- Next.js 16 (App Router) + React 19, TypeScript
- Supabase (auth e banco, via `@supabase/ssr`)
- Pluggy (open finance) para conexão bancária e sincronização
- Cloudflare Workers via OpenNext (`open-next.config.ts`, `custom-worker.ts`)
- Radix Themes + Phosphor Icons, gráficos com Recharts, validação com Zod
- Vitest para testes, ESLint

## Comandos

```bash
npm run dev         # desenvolvimento local
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run build       # build do Next
npm run preview     # build + preview no Cloudflare
npm run deploy      # build + deploy no Cloudflare
npm run cf-typegen  # regenera cloudflare-env.d.ts a partir do wrangler
```

Antes de abrir PR: `npm run lint`, `npm run typecheck` e `npm test`.

## Estrutura

- `app/` — rotas e API (`app/api/pluggy/`, `app/api/finance/`, `app/api/assistant/`)
- `components/` — componentes de UI
- `lib/` — regras de negócio, clientes de Supabase e Pluggy
- `middleware.ts` — sessão e proteção de rotas
- `docs/brand-guidelines.md` — identidade visual

## Segurança

Este app lida com dados bancários. Regras inegociáveis:

- **Nunca** leia, imprima, commite ou cole o conteúdo de `.env.local`,
  `.env.production.local` ou `.env.development.local`. Use `.env.example`
  como referência de quais variáveis existem.
- Chaves de servidor (`SUPABASE_SERVICE_ROLE_KEY`, `PLUGGY_CLIENT_SECRET`,
  `PLUGGY_WEBHOOK_SECRET`, `BOLETO_ENCRYPTION_KEY`, `VAPID_PRIVATE_KEY`,
  `CRON_SECRET`, `OPENAI_API_KEY`) nunca podem aparecer em código de cliente
  nem em variáveis `NEXT_PUBLIC_*`.
- O instrutor de IA recebe **somente resumo agregado**, nunca transações cruas
  nem dados identificáveis. Não amplie esse escopo sem pedido explícito.
- Não afrouxe CSP, RLS do Supabase nem validação de webhook para destravar um bug.
  Antes de mexer nisso, leia `SEGURANCA-BANCARIA.md` e
  `MUDANCAS-2026-09-21-AUDITORIA-SEGURANCA.md`.
- O modo convidado usa dados fictícios e bloqueia conexão bancária. Mantenha assim.

## Convenções

- Commits em Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`),
  mensagens curtas em inglês, como no histórico.
- Branches de trabalho: `codex/<assunto>`.
- Mudanças relevantes ganham um arquivo `MUDANCAS-<data>-<assunto>.md` na raiz,
  seguindo o padrão já existente.

## Atenção ao repositório

Esta pasta é um repositório próprio (remoto `caiomldias/stableai`), mas está
**dentro** de `Projetos-caio`, que é outro repositório (`caiomldias/kanban-faculdade`)
e rastreia estes mesmos arquivos. Não rode comandos git na pasta pai: isso
envia o código do StableAI para o repositório errado.
