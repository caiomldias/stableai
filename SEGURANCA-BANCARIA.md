# StableAI e conexões bancárias

## Antes de habilitar bancos reais

Use um projeto de homologação separado com dados sintéticos, chaves próprias e conectores de teste da Pluggy. O widget mostra os conectores de teste em desenvolvimento. Não use credenciais bancárias reais nessa etapa.

1. Faça backup do banco e teste a restauração em ambiente isolado. Guarde uma cópia protegida e separada da chave já usada em `BOLETO_ENCRYPTION_KEY`. Ela deve representar 32 bytes aleatórios em Base64. Substituir a chave sem recifrar os registros impede a leitura. Use os segredos do Worker para ela, para a chave de serviço e para as credenciais da Pluggy. Separe os segredos do cron e do webhook.
2. No Supabase, habilite [cadastro e verificação TOTP](https://supabase.com/docs/guides/auth/auth-mfa/totp). Exija confirmação de e-mail e revise os redirecionamentos de login. Antes de liberar o primeiro cadastro do autenticador em contas antigas, valide o titular, encerre sessões antigas e combine como recuperar acesso se o aparelho for perdido. Oriente o usuário a manter backup seguro do autenticador. Nunca registre QR, segredo ou código nos logs.
3. Em uma janela de manutenção, pause o cron, as gravações e o acesso à versão antiga. Aplique as migrações pendentes em ordem até [005](supabase/migrations/005_finance_security.sql). Confira se todas as contas têm uma linha em `finance_state` e se a função de validação consegue consultar `auth.sessions`. Mantenha a chave de serviço exclusivamente no servidor. O novo app recusa acesso se a verificação da sessão falhar.
4. Publique o Worker compatível no ambiente de teste. A versão anterior desconhece o formato cifrado e pode sobrescrevê-lo. Para reverter, interrompa as escritas e restaure uma combinação compatível de banco, chave e aplicação. Reconcilie as mudanças posteriores ao backup e os consentimentos ainda ativos na Pluggy.
5. Configure limites distribuídos na Cloudflare para as APIs e limites no Supabase Auth. O limite em memória do Worker é por instância. Restrinja os produtos autorizados no painel da Pluggy aos dados necessários, sem iniciação de pagamentos. Confira que os logs omitem cabeçalhos de autenticação, cookies, códigos OAuth, corpos de requisição e extratos.

## Dados anteriores à migração

O servidor lê o formato antigo e cifra todo o documento financeiro no primeiro carregamento autenticado com segundo fator ou na próxima gravação bem-sucedida. A migração SQL bloqueia novas gravações de documentos em texto aberto e mantém legíveis os registros antigos. AES-256-GCM usa um vetor aleatório por gravação e o identificador do usuário como contexto autenticado. Uma chave comprometida afeta todas as contas.

As novas importações deixam de duplicar saldos e descrições nas tabelas normalizadas. Identificadores das conexões, contas e investimentos, horários, perfil, assinaturas push e eventos de auditoria continuam fora do documento cifrado. Fotos de perfil ficam no bucket público de avatares. Lembretes por e-mail e push omitem valores e nomes.

Confira os volumes anteriores sem listar dados pessoais.

```sql
select count(*) as documentos_pendentes from public.finance_state
where payload <> '{}'::jsonb and not (payload ? 'sealed');
select (select count(*) from public.accounts) as contas,
       (select count(*) from public.transactions) as transacoes,
       (select count(*) from public.investments) as investimentos;
```

Se houver dados antigos, verifique origem e titularidade dos vínculos, faça a conversão controlada em homologação e confira totais e recuperação. Revise dependências de relatórios, retenção das cópias antigas e expiração de backups antes de remover registros. A migração não apaga essas tabelas. Não reative acesso direto pelo navegador.

## Testes de liberação

- Com duas contas de teste separadas, verificar cadastro TOTP, novo login, código incorreto, perda de acesso após logout e recuperação do autenticador. Confirmar que só uma [sessão ativa](https://supabase.com/docs/guides/auth/sessions) com segundo fator pode ler, gravar ou iniciar consentimento.
- Confirmar no Sandbox a importação de duas conexões da mesma instituição, com cartões e investimentos quando disponíveis. Comparar quantidade e valores em múltiplas páginas da [API v2 da Pluggy](https://docs.pluggy.ai/en/reference/basic-concepts). Testar também um conector sem investimentos. Em falha parcial, o app deve preservar o último histórico confirmado.
- Testar salvamentos em duas abas. A gravação desatualizada deve receber 409. Confirmar que anotações e categorias ficam editáveis e que saldos vêm do provedor.
- Testar desconectar com e sem histórico e verificar a revogação no provedor. A chamada externa e a gravação local são operações separadas. Se a revogação funcionar e a gravação falhar, repetir a desconexão. Se o navegador fechar antes do registro inicial, conferir e revogar eventual consentimento diretamente no banco ou na Pluggy.
- Validar cron e webhook, falhas de sincronização, restauração do backup, limites e alertas de operação. Repetir na configuração de produção antes de usar dados reais. A auditoria semanal do GitHub Actions depende de o fluxo estar ativo na branch padrão e de alguém acompanhar as falhas.
