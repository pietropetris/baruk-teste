# Instalação do Baruk

Pacote de instalação com poucos cliques: o botão do README copia o repositório
para a conta do GitHub de quem instala, cria o projeto na Vercel, o banco no
Supabase e aplica as migrações. Cada instalação é independente (ver
[decisoes.md](decisoes.md)).

## Passo a passo

1. **Botão "Instalar com a Vercel"** (README). Entre com o GitHub.
2. Na tela da Vercel, **deixe marcada a opção de criar o repositório privado**
   ("Create private Git Repository"). O repositório copiado é de quem instala;
   privado evita expor o código e, mais tarde, os backups. A documentação do botão não traz parâmetro para forçar isso, então a escolha é
   feita na tela da Vercel (opção vista no fluxo de importação; **não confirmada
   na documentação**, confira no primeiro teste).
3. **Supabase**: a integração da Vercel pede para criar o projeto (pode entrar
   com o GitHub; a conta é criada ali). Ela preenche sozinha as variáveis do
   banco na Vercel.
4. **`INSTALACAO_SEGREDO`**: o botão pede esta variável. Invente uma senha
   longa e guarde. Ela só serve para abrir a página `/instalar`.
5. Aguarde o deploy. No build, `scripts/migrar.mjs` aplica todas as migrações
   (`supabase/migrations/`) no banco novo.
6. Abra `https://SEU-APP.vercel.app/instalar`: informe a senha de instalação, o
   seu e-mail e uma senha. Isso cria o **administrador da instalação** e entra
   em `/instalacao`, onde se cria a congregação e se define o coordenador
   (ver CLAUDE.md → Administração). Depois disso `/instalar` deixa de existir
   (404).

## O que cada peça faz

| Peça | Função |
|---|---|
| `scripts/migrar.mjs` | Roda no `prebuild`. Aplica migrações pendentes pela conexão direta ao Postgres e registra em `supabase_migrations.schema_migrations`, a mesma tabela da Supabase CLI (as duas formas convivem). Sem string de conexão no ambiente, não faz nada. Falha derruba o build. |
| `/instalar` (`app/instalar/`) | Cria o primeiro administrador. Exige `INSTALACAO_SEGREDO`, só funciona enquanto `administradores` está vazia e não é Server Action pública (a checagem fica em `lib/instalacao.ts`). |
| `.env.example` | Lista todas as variáveis. Só `INSTALACAO_SEGREDO` é pedida no botão. |

### Variáveis que a integração Vercel + Supabase cria

O código aceita os nomes dela, além dos nomes do Baruk:

- `NEXT_PUBLIC_SUPABASE_URL` (igual).
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` → usada como `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`next.config.ts`).
- `SUPABASE_SERVICE_ROLE_KEY` → usada como `SUPABASE_SECRET_KEY` (`lib/supabase/admin.ts`).
- `POSTGRES_URL_NON_POOLING` → conexão do `migrar.mjs`.

## A confirmar no primeiro teste real

Escrito a partir da documentação da Vercel, **ainda não testado de ponta a ponta**:

- **Parâmetro `stores` do botão** com `integrationSlug`/`productSlug` = `supabase`.
  Os valores exatos não constam na documentação consultada. Se a Vercel
  recusar, remova `&stores=...` do link: a instalação segue igual, e o
  Supabase é ligado depois em Storage → Supabase da Vercel (ou preencha as
  variáveis de `.env.example` à mão).
- **Migrações num banco vazio**: `000_base.sql` e as demais nunca rodaram pelo
  `migrar.mjs` num banco novo (extensões `postgis` e `pg_cron`, por exemplo).
  Teste primeiro num projeto Supabase descartável.
- **Conexão**: `POSTGRES_URL_NON_POOLING` deve ser a direta (porta 5432). O
  pooler em modo transação não aceita a trava do script.
- **Repositório privado**: confirmar que a opção aparece e que o deploy
  automático segue funcionando.

## Depois de instalar

- **Atualizar**: no GitHub do fork, "Sync fork". O push na `main` gera um
  deploy novo, que aplica as migrações novas sozinho.
- **Configuração do Auth do Supabase**: Site URL e Redirect URLs com o endereço do app
  (usados nos links de redefinição de senha; sem isso o link abre `localhost`). Automático se
  `SUPABASE_ACCESS_TOKEN` (token pessoal do Supabase) estiver nas variáveis da Vercel:
  `scripts/configurar-auth.mjs` roda no build. Sem o token, ajuste em Authentication → URL
  Configuration. O convite não depende disso quando o SMTP do Baruk está configurado.
- **E-mail pelo painel**: em `/instalacao/integracoes` (e no aviso do topo de `/instalacao`) o administrador
  escolhe Gmail, Brevo, Resend ou outro servidor, segue o passo a passo, e o Baruk manda um e-mail de teste
  para ele antes de guardar. Os dados ficam cifrados no banco (`integracoes_config`, chave derivada de
  `INSTALACAO_SEGREDO`; trocar essa senha obriga a informar de novo) e valem na hora, sem novo deploy. O que
  vem do painel tem prioridade sobre as variáveis `SMTP_*`.
- **E-mail do convite**: com o e-mail do Baruk configurado (painel de Integrações ou `SMTP_*`), o app
  envia o convite ele mesmo (`lib/acesso.ts`): texto em português, remetente da instalação, sem o
  limite do e-mail embutido do Supabase e sem editar o modelo no painel. **Sem e-mail configurado,
  nenhum e-mail sai**: ao convidar (coordenador em `/instalacao`, pessoa em Pessoas), a tela mostra o
  **link do convite para copiar** e mandar à pessoa (WhatsApp, por exemplo). O e-mail embutido do
  Supabase não é usado no convite: só entrega a endereços da equipe do projeto.
  O "Esqueci minha senha" do login, sem e-mail do Baruk, cai no e-mail padrão do Supabase (fluxo
  PKCE: abra o link no mesmo navegador do pedido); para outras pessoas, configure o e-mail.
- **Lembretes (opcional)**: defina `NOTIFICACOES_SEGREDO` (uma senha longa) nas variáveis
  da Vercel, além dos canais (VAPID para push, SMTP para e-mail). No build seguinte,
  `scripts/migrar.mjs` ativa `pg_cron` e `pg_net` e agenda `/api/notificacoes` sozinho
  (só em produção; fora da Vercel, informe `BARUK_APP_URL`). Se falhar, vira aviso no
  log e o build segue; aí ative as extensões no Supabase e rode `agendar_notificacoes`
  à mão (`docs/notificacoes.md`).
- Opcionais (IA, e-mail, notificações, mapa): ver `.env.example`.
- **Limites dos planos gratuitos**: o Supabase pausa o projeto após cerca de
  uma semana sem atividade, e o plano Hobby da Vercel é de uso não comercial.
  O Baruk não gera receita, mas leia os termos de cada plano.
- **Backup**: `npm run backup:criar` cria o repositório privado de backup, a rotina
  diária e os segredos (ver `docs/backup/LEIAME.md`). O Google Drive é opcional e
  manual. Manter o projeto do Supabase ativo ainda não está no pacote
  (ver [roadmap.md](roadmap.md)).

## Mais tarde: site próprio com a página de instalação

O botão é só um link para o repositório; o mesmo link serve em qualquer site.
Se o repositório mudar de dono ou de nome, atualize `repository-url` (e
`envLink`) no link.

## Uma conta só para o administrador

O administrador da instalação usa o Baruk com a mesma conta (um e-mail só):

- Se ele é o coordenador e o cadastro está sem acesso, em `/instalacao` toque em
  **Sou eu: usar minha conta**.
- Convidar o e-mail dele (em `/instalacao` ou na ficha da pessoa) só liga o login
  que já existe, sem convite.
- **Remover acesso** dessa pessoa apenas desliga o login: a conta de administrador
  nunca é apagada.
