# StableAI — ícone do app com o cavalo azul

- `apple-touch-icon.png` (180), `icon-192.png` e `icon-512.png` agora são o cavalo azul da tela inicial (`stableai-horse-hero.png`), recortado para preencher o ícone.
- `icon-maskable-512.png` usa o mesmo cavalo com margem, dentro da área segura do Android.
- `public/sw.js`: cache `stable-ia-public-v3` → `v4`, para o Service Worker não servir o ícone antigo.
- Nenhum código mudou além disso. O ícone só muda no iPhone depois do deploy; se o app já estiver na Tela de Início, é preciso remover e adicionar de novo.
