# StableAI — identidade visual com logo de cavalo

## O que foi alterado

- Adicionei a prancha enviada como `public/stableai-logo-board.png`.
- Escolhi a variação `01` (cabeça de cavalo em azul) como marca principal.
- A marca foi aplicada no cabeçalho do app autenticado e na tela de login/cadastro.
- O recorte usa a prancha original em uma grade 5×4, com fundo azul e mesclagem `multiply` para manter o visual azul do StableAI sem exibir a área branca da prancha.
- O arquivo entrou no shell do Service Worker para ficar disponível no modo offline.
- O mascote Gênio continua reservado ao botão flutuante de conversa com a IA.

## Observação sobre os ícones instaláveis

`Logo.png` é uma prancha com 20 variações numeradas, não um arquivo de ícone isolado. Por isso, os ícones PWA/favicons existentes foram preservados para não instalar a prancha inteira como ícone. O logo escolhido já aparece no produto; se quiser outra variação, basta indicar o número (01 a 20) e ajusto o recorte.

## Validação

- `npm run typecheck` — passou.
- `npm run test` — passou: 7 arquivos, 19 testes.
- `npm run lint` — passou.
- `npm run build` — passou.
- `git diff --check` — passou.

Os avisos exibidos são preexistentes do projeto (migração futura de `middleware` para `proxy` no Next.js e aviso de configuração ESM do Vitest).
