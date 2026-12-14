# StableAI — design e revisão de segurança

## Design aplicado

- Nova entrada visual baseada em `DesignAPP.png`: fundo navy quase preto, azul cobalto, CTA em gradiente, cartões arredondados, ícones de ações rápidas e navegação compacta para celular.
- Onboarding com o cavalo azul isolado em `public/stableai-horse-hero.png`, wordmark StableAI, três benefícios, cadastro/login e teste como convidado.
- O asset foi gerado especificamente para o produto a partir da referência visual fornecida; não contém nome, saldo ou informação pessoal.
- Dashboard passou a mostrar o nome real somente quando há sessão, ou `Convidado` no modo de demonstração. O saldo pode ser ocultado, o mês é selecionável e os cards de metas/transações usam os dados disponíveis no app.
- O modo convidado não persiste alterações em `localStorage`; ao sair, os dados demonstrativos desaparecem. O botão de bancos fica bloqueado e sinalizado com cadeado.
- A tela foi verificada em viewport desktop e em 390×844. Corrigi o overflow horizontal que escondia ações rápidas no celular.

## Privacidade e segurança implementadas/revisadas

- A API da IA exige consentimento explícito, recebe apenas valores agregados e metas sem título, usa `store: false`, limita o corpo a 64 KB, limita a resposta e possui timeout de 10 s.
- Perguntas e resumos não são persistidos pelo app. Ainda assim, o usuário deve evitar inserir CPF, senha, linha digitável ou outros dados pessoais na pergunta; o consentimento deixa claro que o texto será enviado ao provedor de IA.
- Sessões anônimas são rejeitadas no servidor, respostas financeiras usam `no-store` e não há dados financeiros no HTML público inicial.
- RLS está habilitado nas tabelas financeiras e políticas são por `auth.uid()`. As rotas do servidor continuam filtrando pelo usuário porque usam `service_role`.
- A sincronização Pluggy valida a propriedade do `clientUserId`; a conexão também é removida apenas quando pertence ao usuário autenticado.
- CSP usa nonce para `script-src` e não libera `unsafe-inline` para scripts. `unsafe-inline` permanece somente em `style-src` por compatibilidade do framework.
- Service worker não armazena navegações, APIs, respostas privadas ou requisições com autorização; limita o cache a assets estáticos.
- Boletos usam criptografia AES-GCM para a linha digitável antes da persistência; dados financeiros restantes continuam protegidos por RLS e pelo acesso server-side.
- Upload de avatar está limitado a JPEG/PNG/WebP e 2 MB, com pasta por usuário.
- `npm audit` não encontrou vulnerabilidades (0 info/low/moderate/high/critical no lockfile atual).
- Varredura dos arquivos rastreados não encontrou atribuições de chaves reais; `.env.example` contém somente placeholders.

## Prioridades recomendadas

### P0 — antes de uso financeiro real

1. Confirmar no painel Supabase que as migrações de RLS estão aplicadas em produção e validar as policies com uma conta de teste A/B. Não executar essa validação usando dados bancários reais.
2. Rotacionar qualquer segredo que já tenha sido exposto em terminal, screenshots, histórico do Git ou logs; manter apenas secrets do Cloudflare/Supabase.
3. Configurar monitoramento e alertas para falhas de autenticação, Pluggy, IA e cron sem registrar payloads financeiros.

### P1 — próxima iteração

1. Migrar o fluxo de autenticação para cookies server-side `HttpOnly`, `Secure` e `SameSite=Lax/Strict`; o cliente atual ainda precisa do token Supabase para algumas chamadas.
2. Trocar o rate limit em memória por Durable Objects/Cloudflare Rate Limiting para funcionar de forma consistente em múltiplos workers.
3. Definir política de retenção e exclusão: apagar `finance_state`, conexões, arquivos de avatar e assinaturas push quando o usuário excluir a conta; revisar backups do Supabase.
4. Fixar allowlist de origens/hosts de metadata e concluir a estratégia de resolução DNS/IP contra rebind antes de aceitar URLs arbitrárias em produção.

### P2 — melhoria contínua

1. Adicionar SAST/secret scanning e `npm audit` ao CI.
2. Fazer teste automatizado de isolamento entre duas contas, teste de CSP em produção e revisão trimestral das dependências.
3. Avaliar criptografia de campos financeiros além de boleto se o modelo de ameaça exigir; a chave deve existir somente como secret do servidor.

## Verificações executadas

- `npm run typecheck` ✅
- `npm run test` ✅ — 7 arquivos, 19 testes
- `npm run lint` ✅
- `npm run build` ✅
- `npm audit --json` ✅ — 0 vulnerabilidades reportadas
- Smoke tests locais: página pública `200`, asset do cavalo `200`, APIs financeiras sem sessão `401`, sem marcadores pessoais no HTML público.
- Inspeção visual local: desktop e viewport móvel 390×844; onboarding e dashboard carregaram sem sobreposição.
- Deploy confirmado em `https://app.stableai.workers.dev` — Cloudflare Version ID `3f41c709-e2a4-4a5b-b928-c3b506c5ca7c`; homepage `200`, asset novo `200`, `/api/finance` sem sessão `401`.

## Limite importante

Não é possível prometer “nenhum dado armazenado” mantendo contas, metas e sincronização bancária. Nesta implementação, o convidado é temporário e a IA não recebe títulos das metas; contas autenticadas ainda persistem os dados necessários ao funcionamento no Supabase. A exclusão completa e a retenção legal precisam ser configuradas no ambiente de produção conforme a política de privacidade do produto.
