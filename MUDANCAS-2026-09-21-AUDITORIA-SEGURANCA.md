# StableAI — auditoria de segurança

Data: 21/09/2026  
Escopo: código local do app Next.js/Cloudflare Workers, migrações Supabase, histórico Git e dependências.

## Resultado executivo

Foram aplicadas correções nos controles que eram possíveis no código e a aplicação passou por typecheck, testes, lint, build e auditoria de dependências. `npm audit` retorna **0 vulnerabilidades** em produção e desenvolvimento.

Dois itens dependem de configuração externa e não foram simulados: proteção anti-bot (Turnstile/WAF) e uma política de criptografia de todo o payload financeiro. A chave `service_role`, segredos Pluggy, OpenAI, cron, VAPID e a chave de criptografia continuam server-side; não foram impressos neste arquivo.

## Matriz das verificações

| # | Verificação | Status | Evidência / decisão |
|---:|---|---|---|
| 1 | Esconder API Keys | OK | Apenas URL/chave anon do Supabase usam `NEXT_PUBLIC_`; `service_role`, Pluggy, OpenAI, cron, VAPID e criptografia são lidos por `getServerEnv` em código server-side. O token de conexão retornado ao navegador é o token curto destinado ao Pluggy Connect. |
| 2 | Limpar secrets do Git | OK | `.gitignore` cobre `.env*` (mantendo apenas `.env.example`). Foi feita varredura do working tree e dos commits acessíveis por padrões de chaves; nenhum segredo material foi encontrado. Se uma credencial real já tiver sido publicada fora desses padrões, ela ainda deve ser revogada/rotacionada. |
| 3 | Public key do DB | OK | O navegador recebe somente `NEXT_PUBLIC_SUPABASE_ANON_KEY`; a `SUPABASE_SERVICE_ROLE_KEY` não é usada em componentes client. |
| 4 | Ativar RLS | OK | `001_initial.sql` ativa RLS e políticas por `auth.uid()` nas tabelas de negócio; `002_push_subscriptions.sql` cobre push; `004_profile_settings.sql` restringe objetos de avatar ao diretório do usuário. |
| 5 | Criptografia de dados | PARCIAL, documentado | Linhas digitáveis de boleto são cifradas com AES-256-GCM antes de entrar em `finance_state.payload`; a chave fica no servidor. Os demais campos dependem da criptografia em repouso do Supabase, não de uma camada adicional por campo. |
| 6 | Auth server-side | OK | Rotas privadas chamam `requireUser`, que valida o Bearer token com `auth.getUser`; OAuth troca o código por sessão em `/auth/callback`. Cron e webhook usam segredos separados em comparação constante. |
| 7 | Restringir acessos | OK | Consultas com `service_role` filtram explicitamente por `user.id`; a sincronização Pluggy valida `item.clientUserId` antes de consultar contas/transações. |
| 8 | Bloquear mass assignment | OK | `FinanceData` agora usa schema Zod estrito, com whitelist no nível raiz e em cada registro aninhado. O perfil envia somente `full_name` e `avatar_url`, sem copiar metadados arbitrários. |
| 9 | Proteger cookies | PARCIAL, intencional | O callback força `SameSite=Lax` e `Secure` quando está em HTTPS. `HttpOnly` permanece falso porque o cliente Supabase do navegador precisa ler a sessão; XSS é mitigado pela CSP nonce/strict-dynamic. Uma migração para sessão exclusivamente HttpOnly exigiria alterar o fluxo client/server. |
| 10 | Hash nas senhas | OK | O app não armazena senhas; cadastro, troca e hash ficam no Supabase Auth. |
| 11 | Rate limit | PARCIAL, adequado para um worker | Janela fixa por usuário cobre assistant (10/min), metadata (20/min), connect-token (10/min), finance read/write (60/min), sync/desconexão Pluggy (10/min) e push (10/30 min). Há limpeza de buckets expirados. Para múltiplas regiões, configurar Cloudflare Rate Limiting/KV/Durable Object. |
| 12 | Bot protection | PENDENTE externo | Não há desafio Turnstile nem regra WAF versionada no repositório. Rate limit não substitui anti-bot; recomenda-se ativar Turnstile/WAF no Cloudflare antes de campanhas públicas de cadastro. |
| 13 | Queries parametrizadas | OK | A aplicação usa o query builder do Supabase (`eq`, `upsert`, `select`, etc.). O único SQL dinâmico da migração usa lista fixa de tabelas e identificadores com `%I`; não há entrada do usuário concatenada. |
| 14 | Validação de inputs | OK | Zod valida assistant, metadata, Pluggy e push; o estado financeiro usa schema estrito; URLs e redirects de metadata são validados contra SSRF, protocolo e tamanho. |
| 15 | Impedir vazamentos de conteúdo | OK | Respostas de IA, Pluggy, metadata, push, conta e cron não repassam mensagens de provedores ou erros internos; retornam mensagens genéricas. O token Connect é reduzido ao único campo necessário. |
| 16 | Restringir uploads | OK | Avatar aceita somente JPEG/PNG/WebP até 2 MiB no client e no bucket Supabase; políticas de Storage exigem que o primeiro diretório seja o `auth.uid()`. |
| 17 | Enxugar respostas de API | OK | Rotas retornam somente campos necessários; especialmente connect-token (`accessToken`), assistant (`answer`) e metadata (`title`, `image`, `price`, `currency`). |
| 18 | Security headers | OK | `next.config.ts` envia `nosniff`, Referrer-Policy, X-Frame-Options, HSTS e Permissions-Policy; middleware aplica CSP com nonce e sem `unsafe-inline` em `script-src`. |
| 19 | Forçar HTTPS | OK | HSTS com `includeSubDomains`, `upgrade-insecure-requests` na CSP e cookies `Secure` em HTTPS. O redirect HTTP→HTTPS deve continuar habilitado no domínio Cloudflare. |
| 20 | Scan de dependências | OK | Next/ESLint 16.3.5, OpenNext 1.20.6, Wrangler 4.136.1 e Vitest 5.0.1 foram atualizados dentro do mesmo major necessário; `npm audit` final: 0 info/low/moderate/high/critical. |

## Alterações de código

- `lib/server-finance.ts`: schema Zod estrito para bloquear campos inesperados e validar estruturas aninhadas.
- `app/api/finance/route.ts`: rate limit no PUT, limite real de corpo mesmo sem `Content-Length` e JSON inválido retorna 400.
- `lib/rate-limit.ts`: remoção de buckets expirados quando o mapa cresce.
- Rotas assistant/metadata/Pluggy/account/push/cron: mensagens de erro externas não são mais repassadas.
- `lib/pluggy.ts`: connect-token reduzido e validação de ownership Pluggy preservada.
- `app/auth/callback/route.ts`: cookies de sessão com `SameSite=Lax` e `Secure` em HTTPS.
- `components/profile-settings.tsx`: atualização de perfil com allow-list de metadados.
- `tests/security-utils.test.ts`: teste de rejeição de campos inesperados no estado financeiro.
- `package.json`/`package-lock.json`: versões corrigidas de dependências.

## Validações executadas

```text
npm run typecheck  ✓
npm run test       ✓ 7 arquivos / 19 testes
npm run lint       ✓
npm run build      ✓
npm audit          ✓ 0 vulnerabilidades
git diff --check   ✓
```

O build emite apenas o aviso futuro do Next.js sobre a convenção `middleware` → `proxy`; não é uma falha de segurança introduzida por esta auditoria.

## Próximos passos externos

1. Ativar Cloudflare Turnstile/WAF para cadastro, login e endpoints públicos.
2. Confirmar no painel Supabase que todas as migrações foram aplicadas no projeto de produção.
3. Garantir rotação imediata de qualquer segredo que tenha sido usado fora do `.env`/Cloudflare Secrets.
4. Se o requisito for criptografia de campo para todo o estado financeiro, definir quais campos precisam de envelope encryption e uma estratégia de rotação antes de alterar o schema.
