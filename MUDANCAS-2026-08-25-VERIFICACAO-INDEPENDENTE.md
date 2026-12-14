# Verificação independente — merge, redeploy e higiene de segredos

Data: 25/08/2026 · Tarefa: auditoria externa, sem alteração de código.

## 1. Resumo das alterações

Nenhuma alteração de código foi feita nesta tarefa. O objetivo foi confirmar, a partir de
fontes externas ao ambiente de desenvolvimento (header HTTP de produção, API do GitHub e
inspeção do repositório local), que o merge do PR #2 e o redeploy realmente entregaram o que
o relatório anterior afirmava.

**Resultado: confirmado integralmente.** Os cinco itens que estavam pendentes na `main`
antes do merge agora estão presentes, e a Content Security Policy servida em produção
corresponde à versão corrigida.

## 2. Arquivos ou áreas afetadas

Nenhuma. Áreas inspecionadas:

- Header HTTP de `https://app.stableai.workers.dev/`
- Branch `main` no repositório remoto
- Execuções do workflow de Integração Contínua
- Working tree e histórico do clone local em `~/Documents/Projetos-caio/Finanças`

## 3. Validações executadas

### Content Security Policy em produção

`connect-src` agora contém exatamente:

```
'self' https://*.supabase.co https://api.pluggy.ai https://connect.pluggy.ai
```

`https://api.openai.com` **não aparece mais**. Nenhuma origem além das efetivamente usadas.

Demais cabeçalhos confirmados na resposta ao vivo:

| Cabeçalho | Valor |
|---|---|
| `strict-transport-security` | `max-age=31536000; includeSubDomains` |
| `x-frame-options` | `DENY` |
| `x-content-type-options` | `nosniff` |
| `referrer-policy` | `strict-origin-when-cross-origin` |
| `permissions-policy` | `camera=(), microphone=(), geolocation=()` |
| `cache-control` | `private, no-cache, no-store, max-age=0, must-revalidate` |

### Branch `main` remota

| Arquivo | Status esperado | Confirmado |
|---|---|---|
| `LICENSE` | presente | HTTP 200, MIT reconhecida pela API do GitHub |
| `.github/workflows/ci.yml` | presente | HTTP 200 |
| `docs/screenshot-main.png` | presente | HTTP 200 |
| `tsconfig.tsbuildinfo` | ausente | HTTP 404 |

PR #2: `state: closed`, `merged: true`, merge commit `ebecf4269e52e55c39d73f177a67c46ba073843a` —
confere com o relatório anterior.

Integração Contínua: última execução na `main` concluída com `success`.

### Higiene de segredos no clone local

| Arquivo | Situação |
|---|---|
| `.env.local` | ignorado pelo Git |
| `.env.development.local` | ignorado pelo Git |
| `.env.production.local` | ignorado pelo Git |
| `.env.example` | rastreado, com valores vazios |

Varredura do histórico completo (`git log --all --name-only`): o único caminho iniciado por
`.env` que já existiu no versionamento é `.env.example`. Nenhum arquivo de ambiente real
passou pelo Git.

## 4. Pendências ou observações

### Bloqueante para a próxima tarefa

**O clone local está desatualizado e na branch errada.** O checkout está em
`codex/profile-settings`, e a `main` local aponta para `f5cee30`, enquanto `origin/main` já
está em `ebecf42` — o merge commit não foi puxado. Iniciar a próxima tarefa a partir daqui
produz conflito ou retrabalho.

```bash
git checkout main && git pull origin main
```

### Observações

1. **`MUDANCAS-2026-08-25-MERGE-REDEPLOY.md` está untracked.** Decidir se os relatórios de
   tarefa entram no versionamento ou se o padrão `MUDANCAS-*.md` vai para o `.gitignore`.
   Hoje eles existem só na máquina local.

2. **`StableAI Mobile App Design.zip` está untracked na raiz.** Mover para fora do diretório
   do repositório ou adicionar ao `.gitignore`, para não entrar num commit por acidente.

3. **`CLAUDE.md`, `AGENTS.md` e `PROJECT_SPEC.md` estão na raiz do repositório público.**
   Não é um problema técnico, mas é a primeira coisa que um avaliador vê ao abrir a raiz, e
   ela informa a leitura que ele faz do resto. Duas opções defensáveis: mover para `docs/`,
   ou manter e declarar o uso de agentes numa seção curta do README.

4. **Credenciais Pluggy.** Não estão no Git e nenhum banco real foi conectado ainda, então o
   risco atual é baixo. Rotacionar antes da primeira conexão com instituição financeira.
