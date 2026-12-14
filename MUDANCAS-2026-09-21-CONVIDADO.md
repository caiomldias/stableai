# StableAI — nome neutro no modo convidado

## Alteração

- O modo convidado agora exibe `Convidado` no perfil e no avatar, em vez de usar qualquer nome pessoal.
- A busca confirmou que não há referências a `Caio` ou `caiodias` no código de `app`, `components`, `lib`, `public` ou `tests`.
- Contas autenticadas continuam usando o nome/foto definidos pelo próprio usuário.

## Validação

- `npm run typecheck` — passou.
- `npm run test` — passou: 7 arquivos, 19 testes.
- `npm run lint` — passou.

O deploy ainda não foi executado para esta correção.
