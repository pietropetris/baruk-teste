@AGENTS.md

# Baruk

App de gestão de congregações (Testemunhas de Jeová). Começou pelos relatórios
mensais de serviço de campo e deve crescer para partes, saídas de campo,
territórios, discursos etc. Congregação em teste: **Rio do Campo (nº 78253)**.

Gratuito, sem fins lucrativos e independente (não oficial); será software livre
(AGPL), com uma instalação por congregação ou compartilhada entre algumas:
princípios em [docs/decisoes.md](docs/decisoes.md). Pendências e decisões em
aberto: [docs/roadmap.md](docs/roadmap.md).

## Stack

- Next.js 16 (App Router, `cacheComponents`, Turbopack) — APIs mudaram em relação
  a versões antigas; consulte `node_modules/next/dist/docs/` antes de usar algo novo.
- React 19, TypeScript, Tailwind CSS 4, lucide-react.
- Supabase (Postgres + Auth) via `@supabase/ssr`; segurança por **RLS**.
- `pdf-lib` para o S-21.

## Convenções

- **Português** em tudo: nomes de variáveis, funções, comentários, textos e
  mensagens de commit.
- **Regras importantes ficam também no banco** (RLS, constraints, triggers) —
  a UI decide o que mostrar, o banco garante. O publicador pode chamar a API
  do Supabase direto com a chave pública.
- **Migrações**: `supabase/migrations/NNN_nome.sql`, numeradas, idempotentes.
  Aplicadas pela **Supabase CLI**: o usuário roda `npx supabase db push` (a CLI
  está ligada ao projeto e registra o que já foi aplicado; confira com
  `npx supabase migration list`). A CLI já executa cada arquivo numa transação,
  então não use `begin`/`commit` nas novas. `000_base.sql` é o estado completo
  até a 016 (cria um banco novo); as antigas 002–016 ficam em
  `supabase/migracoes-antigas/`, só como histórico. Após cada migração,
  atualize `supabase/schema.sql` (estado completo, para leitura). Última: **058**
  (a próxima é a **059**).
- Páginas com dados do usuário: componente async dentro de `<Suspense>`
  (exigência do `cacheComponents`); `params`/`searchParams` são Promises.
  Hooks como `usePathname` também precisam de `<Suspense>`.
- Server Actions retornam estado para `useActionState`; em erro, devolvem os
  valores enviados (o React 19 limpa o formulário após cada envio).
- Commits só quando o usuário pedir; mensagem em português + linha
  `Co-Authored-By`.
- **Liga/desliga**: preferências que valem na hora usam o interruptor
  `_visao/interruptor.tsx` (estilo iPhone, trilho na primária), não caixa de marcação.
- **Cores**: paleta própria em `app/globals.css` — `primaria-50…950` (verde;
  600 = #173D35) para botões, destaques e foco; `dourado` (#D8C39A, a pena do
  logo); `marfim` (#F5F0E5, fundo da página). Não use `indigo-*` nem outras
  cores do Tailwind no lugar da primária; cartões e campos continuam brancos.
  Os ícones do app (`scripts/icones/gerar.mjs`) usam as mesmas cores.
- **Modo escuro** (Configurações → Aparência: Claro, Escuro, Automático ou Alternado (por
  horários ou pelo nascer/pôr do sol calculado no aparelho); escolha no aparelho, `lib/tema.ts`): `<html data-tema="escuro">` troca as variáveis
  da paleta em `app/globals.css` (neutros invertidos com tom verde, primária
  600 continua fundo de botões e 700–950 viram textos claros, status em tons
  suaves). Não use `dark:` nos componentes; use as classes de sempre. Cor nova
  de status (ex.: `sky`) precisa entrar nesse bloco.

## Regras para código novo (instalações independentes)

Para o Baruk poder rodar em qualquer congregação e hospedagem compatível
([docs/decisoes.md](docs/decisoes.md)):

- **Sem dependência de uma hospedagem**: nada de recursos exclusivos da Vercel
  (Cron, KV, Blob, Edge Config…). Agendamentos e filas ficam no Supabase
  (pg_cron) ou em algo genérico.
- **Configuração em variáveis de ambiente**: endereços, chaves e credenciais
  nunca ficam fixos no código; toda variável nova entra no `.env.example`.
  Nada específico de uma congregação no código (nome, número, cidade): isso
  vem do banco.
- **Recursos com custo ou serviço externo são opcionais** (IA, WhatsApp,
  notificações, e-mail extra): sem credencial configurada, o recurso fica
  desligado e escondido, e o resto do app funciona normalmente.
- **Trocas entre congregações ou instalações** só por funções e formatos
  versionados (como o JSON `baruk-registros`), com identificadores globais:
  UUID da pessoa e número oficial da congregação, nunca ids locais de tabela.
- **Nada de dados reais no repositório** (nomes, telefones, exportações,
  backups), nem credenciais, nem formulários oficiais novos (S-88 etc.) —
  o repositório será público.
- **IA só pela camada `lib/ia/`**: nenhum módulo chama a biblioteca de um
  provedor de IA diretamente. `lib/ia/provedor.ts` atende Claude (biblioteca
  oficial da Anthropic) e OpenAI, Gemini ou serviços compatíveis (AI SDK,
  pacote `ai`); `lib/ia/config.ts` decide provedor e modelos pelas variáveis
  de ambiente (`.env.example`). Sem configuração válida, a IA fica desligada.
- **SQL portável**: migrações em SQL do Postgres, sem depender de recursos
  pagos do Supabase; o que for específico do Supabase (Auth, `auth.uid()`)
  fica concentrado nas funções de permissão.

## Estrutura

- `app/(app)/` — área logada. Menu: no desktop (`lg`), barra lateral fixa
  (`barra-lateral.tsx`: Baruk, congregação e número no topo; áreas com
  subitens expansíveis, que substituem as abas do topo; usuário,
  Configurações e Sair na base). No celular e no tablet, cabeçalho e barras de abas:
  - `(meu)/` — área "Meu Relatório" do cabeçalho, com abas (barra inferior no
    celular, `_visao/abas-area.tsx`, a mesma do secretário): `horas/`
    "Registrar horas" (diário, só no aparelho; abre offline; é a página inicial
    de quem não é secretário) e `publicador/` "Meu relatório" (mês anterior ou atual).
  - `secretario/` — área do secretário com abas: Relatórios (Visão
    Congregacional), Reuniões (assistência, `secretario/reunioes`), Registros,
    Pessoas (Pessoas da Congregação), Grupos (Grupos de Campo) e Funções
    (administração de funções);
    `secretario/registros/exportar/route.ts` exporta os registros (S-21 em
    PDF, CSV ou JSON) e `secretario/registros/importar/` os importa.
  - `registros/` — Registros de Publicador para coordenador, SS, SG e o
    próprio publicador (o secretário usa a aba dele).
  - `grupo/` — "Meu Grupo" (superintendente de grupo).
  - `configuracoes/` — Configurações: Aparência (tema, no aparelho),
    Notificações (só *onde receber*: aparelho e e-mail) e Privacidade (links para
    os textos e `exclusao/`, o pedido de exclusão).
  - `lembretes/` — área Lembretes, para todos (escondida sem canal de
    notificação): item único do menu, com abas em pílulas no topo
    (`abas.tsx`): Relatório, Contas (rota `funcoes/`, `_funcoes/`, só para quem tem
    lembretes de função), Manutenção (só o Contato de Manutenção, migração 039),
    Designações, Eventos (o secretário cadastra), Silêncio e Enviados (rota
    `historico/`, migração 036). Cartão "Onde você recebe" ao lado no desktop
    e embaixo no celular. Menu mobile: ícones no cabeçalho + ⋮
    (`menu-celular.tsx`) com todos os itens pelo nome; a lista de itens é
    única (`menu-itens.ts`, usada também pela barra lateral).
  - `_administracao/` — seção Administração (funções, SGs, histórico), na aba **Funções**
    da Visão Congregacional (`secretario/funcoes/`).
  - `administracao/` — a mesma seção para o coordenador que **não** é
    secretário (escudo no menu; abas Funções e Acessos) e para o SS que não
    é secretário (só Funções, sem abas); o secretário que
    abre `/administracao` vai para `/secretario/funcoes`.
  - `instalacao/` — administrador da instalação (congregações e coordenadores);
    `instalacao/integracoes/` é o esqueleto do painel de Integrações (IA, e-mail, WhatsApp).
  - `designacoes/` — Designações, para todos (abas: **Reunião** — página com as abas internas Meio de semana e Fim de
    semana (`/designacoes` e `/designacoes/fim-de-semana`), em cartões com seções coloridas —, Campo, Limpeza, Indicadores e som; seletor de semana `?semana=`).
    Componentes em `designacoes/_componentes/`; regras e dados em `lib/designacoes/`.
  - `testemunho-publico/` — seção **Testemunho público** do menu (abas `abas.tsx`): **Horários** (`/testemunho-publico`: só testemunho público, a semana em
    linhas por dia com "Adicionar" e o painel "Novo horário" ao lado no desktop / tela cheia no celular, `_componentes/horarios-semana.tsx` e `painel-horario.tsx`),
    **Horários fixos** (`fixos/`, recorrentes por dia da semana), **Equipamentos** e **Pontos** (mapa dos pontos de TP). O formulário comum
    (`campo/_componentes/form-turno.tsx`, ferramenta em cartões + "Quantos usar") serve às duas telas e à Editar programação.
  - `campo/` — `campo/programacao` (**Editar programação**, aberta a partir de Designações → Campo: saídas de campo e testemunho público avulsos ou fixos;
    TP dentro da saída em passos de 15 min, migração 056), `campo/horarios` (saídas de campo e TP juntos, sem item no menu) e os componentes/ações de TP
    compartilhados (`campo/actions.ts`, `campo/_componentes/`).
  - `territorios/` — área Territórios com abas (`territorios/abas.tsx`, acesso em `lib/territorios/acesso.ts`; no celular a barra inferior traz as abas):
    **Usar em campo**
    (`/campo-territorio`: todo publicador vê os territórios em leitura; o dirigente registra o que trabalhou do território da saída, migração 033; toque na quadra
    abre "Marcar quadra como feita", migração 048), **Análise de territórios** (`territorios/analise/`: comissão, servo de
    territórios e SGs; registros por data, última cobertura e médias) e **Editar territórios** (`/territorios`; para quem só
    vê, "Mapa dos territórios"). O layout das rotas é o mesmo (`AreaTerritorios`).
  - `_visao/` e `_registros/` — componentes compartilhados (pastas privadas);
    `_visao/captura-voz.tsx` é a captura de voz comum aos microfones.
  - `_assistente/` — assistente de voz (microfone flutuante, no layout).
- `app/login`, `app/esqueci-senha` (pede o link de redefinição; resposta sempre igual, `enviarRedefinicaoDeSenha` em `lib/acesso.ts`), `app/auth/confirmar` (link de convite e de redefinição), `app/definir-senha`.
- `app/instalar/` — primeiro acesso de uma instalação nova (cria o administrador;
  exige `INSTALACAO_SEGREDO`; some quando já há administrador). `scripts/migrar.mjs`
  aplica as migrações no `prebuild` quando há string de conexão no ambiente.
- `app/privacidade` ("Como o Baruk usa seus dados") e `app/termos` (versão
  preliminar): páginas públicas, sem login (`ROTAS_PUBLICAS` em
  `lib/supabase/proxy.ts`), com link no login. **Ao mudar o que o app guarda,
  mostra ou envia a serviços externos, atualize `/privacidade` e a data dela.**
- `lib/` — `permissoes.ts` (regras de acesso), `acesso.ts` (logins: situação e
  convite, com a chave secreta), `pessoa.ts` (pessoa logada),
  `mes.ts` (meses e ano de serviço), `registro.ts` (metas do PR e métricas),
  `abono.ts` (LDC), `types.ts`, `s21/` (modelo PDF + gerador),
  `exportacao/` (dados comuns, CSV e JSON das exportações), `contatos/`
  (lista de contatos e seus PDF/CSV/Word; `zip.ts` monta o .docx), `importacao/`
  (leitores de JSON e CSV, casamento de pessoas), `ia/` (IA opcional, só no servidor:
  `config.ts` lê o provedor e os modelos do ambiente, `provedor.ts` é a camada
  única de chamada, `folha-assistencia.ts` a leitura da folha, `comandos.ts`
  os pedidos do assistente), `comandos/` (catálogo do assistente de voz,
  resolução de nomes e datas, entrega para a tela aberta),
  `notificacoes/` (config dos canais, envio por Web Push e SMTP, lembretes),
  `supabase/` (clientes; `admin.ts` usa a chave secreta, só no servidor).
- `proxy.ts` — renova a sessão e protege rotas (antigo middleware). Ficam fora
  do login: `/sw.js` e `/api/notificacoes` (protegida pelo próprio segredo).
- Backup: modelo da rotina diária em `docs/backup/` (GitHub Actions num
  repositório **privado** separado → Google Drive); nunca ativar no repositório
  do Baruk, que será público.
- Logo: `app/logo-pena.tsx` (desenho em `scripts/icones/pena.svg`). Favicon
  (`app/icon.svg`, `app/favicon.ico`), ícone do iPhone (`app/apple-icon.png`)
  e do manifesto (`public/icones/`) são gerados por
  `node scripts/icones/gerar.mjs`; o manifesto é `app/manifest.ts`.

## Documentação por módulo

Leia o arquivo do módulo **antes** de mexer nele (e atualize-o junto com o código):

- [docs/modelo-de-dados.md](docs/modelo-de-dados.md) — tabelas e o que cada uma guarda (tabela nova entra aqui).
- [docs/designacoes.md](docs/designacoes.md) — reuniões, campo, limpeza, indicadores e som, sorteio, famílias e situação para partes.
- [docs/registros.md](docs/registros.md) — S-21 (PDF) e exportação/importação (CSV e JSON `baruk-registros`).
- [docs/assistencia.md](docs/assistencia.md) — assistência às reuniões, leitura da folha por IA, S-88.
- [docs/notificacoes.md](docs/notificacoes.md) — Web Push, e-mail, agendamento (pg_cron) e lembretes das funções.
- [docs/voz.md](docs/voz.md) — relatório por voz e assistente de voz (IA).
- [docs/diario-offline.md](docs/diario-offline.md) — Registrar horas (diário no aparelho) e modo offline.
- [docs/2fa.md](docs/2fa.md) — segundo fator dos anciãos (TOTP): exigência por congregação, códigos de recuperação, redefinição.
- [docs/instalacao.md](docs/instalacao.md) — pacote de instalação (botão da Vercel, migrações no build, `/instalar`).
- [docs/testemunho-publico.md](docs/testemunho-publico.md) — carrinhos, displays e mesas, pontos azuis no mapa, horários (avulsos, fixos e dentro da saída de campo).
- [docs/territorios.md](docs/territorios.md) — Territórios (etapa 1 feita): PostGIS, VIDA, acesso pela saída de campo, IA dos cartões.

## Regras de domínio

- **Papéis e acesso**
  - Secretário: lê e edita tudo da congregação (pessoas, grupos, relatórios).
  - Comissão de serviço (secretário, coordenador, SS): lê registros de todos.
  - Superintendente de grupo (SG): lê o próprio grupo.
  - Publicador: envia e vê o próprio relatório/registro; não edita registro.
  - Um secretário, um coordenador e um SS ativos por congregação; todos anciãos (o coordenador pode
    autorizar servos ministeriais como secretário ou SS, migração 046).
    Ancião e servo ministerial são homens.
- **Administração** (migração 020; as regras ficam nas funções do banco)
  - **Administrador da instalação** (`/instalacao`, tabela `administradores`):
    cria congregações e define o coordenador pelo nome (usa o cadastro ativo
    com esse nome ou cria um de ancião) e o convida por e-mail. **Não lê os
    dados das congregações**: só nome, número, coordenador e quantas pessoas
    ativas (`congregacoes_da_instalacao`). A mesma conta pode ser também a de
    uma pessoa da congregação (botão "Sou eu: usar minha conta", ou convite
    para o e-mail do administrador, que só liga o login); aí vê os dados pela
    função da pessoa. Pode não ter cadastro em congregação
    (a página inicial dele é `/instalacao`).
  - **Coordenador** (aba Funções da Visão Congregacional, ou `/administracao` se não
    for secretário): designa secretário e SS
    (`designar_funcao`; quem tinha deixa a função; o secretário só é trocado,
    o SS pode ficar vazio) e os SGs (`designar_superintendente_grupo`, anciãos
    e servos). O secretário vê as funções sem editar e também troca os SGs
    (na seção e na aba Grupos). Coordenador e
    secretário convidam e removem acessos (o coordenador na aba Acessos).
  - **Acumular funções** (congregação muito pequena) exige confirmação: sem
    `acumular`, o banco responde o erro `BK001` com a pergunta e a tela mostra
    "Confirmar e acumular".
  - A edição direta de `funcoes` continua bloqueada (`validar_pessoa`); as
    funções da 020 ligam `baruk.definindo_funcoes` durante a troca.
  - **Funções de servo** (migração 022, card "Contas e publicações" da
    seção): servo de contas (designado pelo **secretário**), servo de
    publicações (pelo **SS**) e administrador da conta bancária (pelo
    **coordenador**); `designar_servo` confere quem designa. Os outros veem
    sem editar. No app, essas funções têm por enquanto só os lembretes
    (ver `docs/notificacoes.md`), na aba Funções da área Lembretes.
- **Meses e prazos**
  - Telas abrem no **último mês fechado**; o publicador envia o mês anterior ou o atual.
  - Mês em andamento sem relatório = "Em aberto" (cinza); mês fechado =
    "Pendente" (âmbar); ano de serviço encerrado = "Não enviado" (cinza).
  - **Ano de serviço**: setembro a agosto; identificado pelo ano de início e
    exibido como "2026–2027".
  - Relatórios **não são excluídos** (o secretário só edita).
- **Horas e pioneiros**
  - Pioneiros (PR, PA, PE, MC) relatam horas; os demais marcam "Participou".
  - PA é marcado no relatório de cada mês; PR/PE/MC vêm do cadastro.
  - **Abono (LDC)**: só PR; conta no total até completar **55 h no mês**
    (o limite só restringe o abono); o valor registrado é sempre preservado.
    Soma com LDC aparece **só nos Registros**; a Visão Congregacional usa só
    horas de campo.
  - Meta do PR: **600 h/ano**; média necessária = faltam ÷ meses ainda
    relatáveis (a partir do último mês fechado, sem relatório).
- **Situação do publicador**
  - "Inativo" é **calculado**: não PR/PE/MC, sem participação nos últimos 7
    meses fechados (e com cadastro há 7+ meses). Não altera o cadastro.
  - "Desativado" = cadastro com `ativo = false`. São conceitos diferentes.
- **Observações**
  - Do publicador: o secretário vê; a pessoa vê as suas só nos meses como pioneiro.
  - Do secretário (registro oficial): comissão e SG veem; o publicador não.
- **Exibição**
  - Congregação com um só grupo: o grupo aparece como "Grupo <congregação>".
  - Datas na UI: dd/mm/aaaa (campo próprio com calendário em português; o
    input nativo segue o idioma do navegador). Em Registrar horas o campo
    mostra a data por extenso ("Terça-feira, 20 de outubro de 2026") e volta
    para dd/mm/aaaa ao digitar.
  - Relatórios do mês (Visão Congregacional e Meu Grupo): cards Relatórios
    enviados (o card abre a exibição por Status), Pioneiros regulares,
    Pioneiros auxiliares e Publicadores ("Relatando" = relatórios enviados com
    aquele serviço; cada valor copiável). "Exibir por": Geral, Status
    (pendentes no topo) e Categoria de serviço. Com mais de um grupo, card
    Totais (participaram, horas, estudos) abaixo do último. Secretário: menu ⋮
    de cada grupo → "Editar relatórios do mês" (todas as pessoas do grupo de
    uma vez; `salvarMesEmMassa`, mesmos campos do "Editar todos" do registro).

## Ferramentas do Claude Code (`.claude/`)

- **Hooks** (`.claude/settings.json`, scripts em `.claude/hooks/`):
  `verificar-commit.mjs` bloqueia commit com `.env`, chaves/senhas, PDF, planilha,
  backup ou exportação novos; `verificar-push.mjs` bloqueia push com migração local
  não aplicada no banco ou erro no `tsc` (cada push na `main` vai para produção).
  Falso alarme: o usuário faz o commit/push no próprio terminal.
- **Skill `/migracao`**: cria a próxima migração no modelo do projeto e atualiza
  `schema.sql` e a linha "Última" acima.
- **Agente `revisor-rls`**: revisa a segurança de uma migração (RLS, policies,
  funções `security definer`, acesso de `anon`) antes do `db push`.

## Como testar

- `npx tsc --noEmit`, `npx eslint`, `npx next build`.
- No Windows o `npm run dev` às vezes não percebe arquivos alterados (inclusive
  CSS); se algo parecer antigo, reinicie-o. Para conferir telas sem depender
  dele: `npx next build` e a configuração **baruk-producao** de
  `.claude/launch.json` (porta 3005).
- **Testes no celular: use a versão de produção** (`baruk-producao`, porta 3005,
  em `http://<IP do PC>:3005`). No `npm run dev`, o React mede o tempo das
  respostas do servidor com o relógio do PC; com o relógio do celular
  diferente, essa medição falha ("Failed to execute measure… negative time
  stamp") e respostas de Server Actions podem nunca chegar (ex.: a leitura da
  folha ficava girando). Só acontece em desenvolvimento.
- Usuários de teste existem para cada papel (secretário, superintendente,
  pioneiro, publicador); peça as credenciais ao usuário — não as grave no repo.
- Não salvar dados nem enviar e-mails em testes sem o usuário pedir.

