# StableAI — opção de conectar bancos

## O que foi alterado

- O atalho **Bancos** no dashboard agora abre diretamente `Mais > Conexões` para contas autenticadas.
- O cartão de estado vazio **Nenhuma conta** ganhou o botão **Conectar banco**, com o mesmo destino.
- A tela de conexões continua usando o Pluggy Connect já existente: o token é criado no servidor, a autenticação ocorre no fluxo do Pluggy e a sincronização passa pela rota protegida com verificação de proprietário do item.
- O modo convidado permanece isolado: os atalhos exibem cadeado e mostram que a conexão está disponível somente para contas reais. Nenhuma credencial bancária é solicitada ou persistida no modo convidado.

## Validações

- `npm run typecheck` — passou.
- `npm run test` — passou: 7 arquivos, 19 testes.
- `npm run lint` — passou.
- `npm run build` — passou.
- Teste manual local — o botão **Bancos** no modo convidado exibiu o aviso de bloqueio esperado.

## Publicação

- URL: https://app.stableai.workers.dev
- Cloudflare Worker version: `3b7f2b31-d489-419f-b9ca-fa2d8e703bac`
- Produção verificada: página inicial `200`, `/api/finance` sem sessão `401` e cabeçalhos de segurança ativos (HTTPS, CSP e `nosniff`).

## Como usar

1. Entre com uma conta real.
2. No dashboard, toque/clique em **Bancos** ou em **Conectar banco** no cartão de contas.
3. Na aba **Conexões**, toque em **Conectar banco**.
4. Conclua a autenticação dentro do Pluggy Connect. Depois, o StableAI sincroniza as contas autorizadas.

O botão fica bloqueado para convidados por segurança e para evitar qualquer associação de dados bancários a uma sessão de demonstração.
