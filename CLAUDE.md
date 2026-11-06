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
  atualize `supabase/schema.sql` (estado completo, para leitura). Última: **027**
  (a próxima é a **028**).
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
- **Modo escuro** (Configurações → Aparência: Claro, Escuro ou Automático; escolha
  no aparelho, `lib/tema.ts`): `<html data-tema="escuro">` troca as variáveis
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
    Pessoas (Pessoas da Congregação) e Grupos (Grupos de Campo);
    `secretario/registros/exportar/route.ts` exporta os registros (S-21 em
    PDF, CSV ou JSON) e `secretario/registros/importar/` os importa.
  - `registros/` — Registros de Publicador para coordenador, SS, SG e o
    próprio publicador (o secretário usa a aba dele).
  - `grupo/` — "Meu Grupo" (superintendente de grupo).
  - `configuracoes/` — Configurações: Aparência (tema, no aparelho),
    Notificações, Lembretes da função (`_lembretes/`, só para quem tem a
    função) e Privacidade (links para os textos e `exclusao/`, o pedido de exclusão).
  - `_administracao/` — seção Administração (funções, SGs, histórico), no fim
    de Pessoas da Congregação (botão "Administração" no topo rola até ela).
  - `administracao/` — a mesma seção para o coordenador que **não** é
    secretário (escudo no menu; abas Funções e Acessos) e para o SS que não
    é secretário (só Funções, sem abas); o secretário que
    abre `/administracao` vai para `/secretario/pessoas#administracao`.
  - `contas/` e `publicacoes/` — área própria dos lembretes do servo de
    contas e do servo de publicações (item do menu), quando a pessoa a liga
    em Configurações; para o secretário, `secretario/contas` e
    `secretario/publicacoes` (abas da Visão Congregacional; no celular, no ⋮).
    Página comum em `_servos/area.tsx` (lembretes + histórico do que foi feito).
  - `instalacao/` — administrador da instalação (congregações e coordenadores).
  - `designacoes/` — Designações, para todos (abas: Meio de semana, Fim de
    semana, Campo, Limpeza, Indicadores e som; seletor de semana `?semana=`).
    Componentes em `designacoes/_componentes/`; regras e dados em `lib/designacoes/`.
  - `_visao/` e `_registros/` — componentes compartilhados (pastas privadas);
    `_visao/captura-voz.tsx` é a captura de voz comum aos microfones.
  - `_assistente/` — assistente de voz (microfone flutuante, no layout).
- `app/login`, `app/auth/confirmar` (link de convite), `app/definir-senha`.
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

## Modelo de dados

- `congregacoes` — id = número oficial.
- `pessoas` — toda pessoa da congregação, **com ou sem login**
  (`usuario_id` opcional → `auth.users`). `designacao` (publicador/servo/ancião),
  `pioneiro_regular` | `pioneiro_especial` | `missionario_campo` (excludentes),
  `funcoes` (secretario, coordenador, superintendente_servico — só mudam pelas
  funções da Administração, ver abaixo), dados do S-21 (sexo, esperança, datas),
  `ativo` (false = **cadastro desativado**, ex.: mudou-se).
- `contatos` — telefone, endereço (com `endereco_atualizado_em`, preenchido
  pelo banco) e contato de emergência; um por pessoa, **só o secretário** lê e
  edita. Não aparece nos registros nem nas exportações dos registros; tem a
  própria Lista de contatos (`secretario/pessoas/contatos`: cópia por pessoa
  ou várias, exportação em PDF, CSV e Word, com ou sem emergência).
- `assistencias` — assistência às reuniões (S-88): congregação, mês, reunião
  (`meio_semana`/`fim_semana`), semana 1–5, número **ou** nota (não houve
  reunião). Só o secretário. Semana sem linha = não preenchida.
- `grupos` — grupos de campo, `superintendente_id`.
- `relatorios` — um por pessoa e mês (`mes` = 1º dia). `tipo_servico` do mês
  (publicador, pioneiro_auxiliar, pioneiro_regular, pioneiro_especial,
  missionario_campo), `horas` (de campo), `horas_abono` (LDC, só PR),
  `estudos`, `participou_ministerio`, `observacoes` (do publicador).
- `observacoes_registro` — observação **do secretário** por pessoa e mês.
- `administradores` — logins de administrador da instalação (entram por SQL).
- `solicitacoes_exclusao` — pedidos de exclusão de dados (migração 021): a
  pessoa pede em Configurações (`solicitar_exclusao`; nome, e-mail e
  congregação copiados pelo banco; um pendente por login) e o administrador
  da instalação responde em `/instalacao` (concluído ou recusado, com texto).
- `historico_funcoes` — cada designação ou saída de secretário, coordenador,
  SS, SG e das funções de servo (quem, quando, por quem); preenchido por
  triggers. Comissão de serviço lê.
- `servos_designados` — servo de contas, servo de publicações e
  administrador da conta bancária (migração 022): um de cada por congregação,
  ancião ou servo ministerial ativo; fora de `funcoes`. Só `designar_servo`
  grava; cadastro desativado ou que vira publicador sai da função (trigger).
- `lembretes_funcao` — escolhas de cada pessoa para os lembretes das funções
  (contas e inventário de publicações; dia, hora, repetições, insistência; `ativado_em`); o trigger confere
  quem pode ter cada lembrete (`papel_lembrete`).
- `lembretes_ciclos` — por pessoa, lembrete e ciclo (semana, mês ou
  trimestre): último aviso, "Me lembre de novo" e "Já fiz". O envio grava
  (chave secreta); a pessoa responde por `responder_lembrete`.
- Designações (migração 025; ver "Designações" abaixo): `editores_designacoes`
  (até 3 por congregação), `semanas_reuniao` (evento da semana),
  `partes_reuniao` (partes do meio e do fim de semana e o apoio: indicadores,
  som, microfone), `saidas_campo` + `designacoes_campo`, `grupos_limpeza` +
  `grupos_limpeza_membros` (pessoa em um grupo só) + `limpeza_config` (início
  do rodízio) + `limpeza_semanas` (exceções). Semana = a segunda-feira.
- `familias` + `familias_membros` (migração 027; pessoa em uma família só;
  o secretário grava, a comissão lê) e `situacoes_partes` (limitado, não
  habilitado, repreendido; **confidencial**: só a comissão lê, só o
  secretário define por `definir_situacao_partes`). Sem coluna de
  congregação nelas: tabela com chave para pessoas **e** congregacoes faz a
  API achar duas ligações e quebra a consulta do cadastro (ver 026).
- Login de uma pessoa: convite por e-mail (`inviteUserByEmail`), a pessoa
  define a senha em `/definir-senha`. Não há cadastro aberto.

## Regras de domínio

- **Papéis e acesso**
  - Secretário: lê e edita tudo da congregação (pessoas, grupos, relatórios).
  - Comissão de serviço (secretário, coordenador, SS): lê registros de todos.
  - Superintendente de grupo (SG): lê o próprio grupo.
  - Publicador: envia e vê o próprio relatório/registro; não edita registro.
  - Um secretário, um coordenador e um SS ativos por congregação; todos anciãos.
    Ancião e servo ministerial são homens.
- **Administração** (migração 020; as regras ficam nas funções do banco)
  - **Administrador da instalação** (`/instalacao`, tabela `administradores`):
    cria congregações e define o coordenador pelo nome (usa o cadastro ativo
    com esse nome ou cria um de ancião) e o convida por e-mail. **Não lê os
    dados das congregações**: só nome, número, coordenador e quantas pessoas
    ativas (`congregacoes_da_instalacao`). Pode não ter cadastro em congregação
    (a página inicial dele é `/instalacao`).
  - **Coordenador** (fim de Pessoas da Congregação, ou `/administracao` se não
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
    (abaixo, em Notificações), em Configurações ou numa área própria
    (Contas/Publicações, migração 024).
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

## Designações (migração 025)

- **Montagem manual** (sem copiar textos das publicações: os termos do
  jw.org proíbem distribuir textos do site como parte de um app ou subi-los
  a um servidor usado por um app). Todos da congregação veem; nomes por
  `pessoas_designaveis` (pessoas_select não libera os outros ao publicador).
- **Quem edita** (`pode_editar_designacoes`; a tela usa
  `minhas_areas_designacoes`): meio e fim de semana — coordenador e Editores
  de Designações; campo — SS, coordenador e editores; limpeza — editores e
  SS; indicadores e som — editores e coordenador. Editores: até 3, definidos
  pelo coordenador ou secretário (card na Administração; histórico).
- **Regras no banco** (`salvar_reuniao`, `salvar_apoio`, `pessoa_apta`):
  - Meio de semana: presidente (servo/ancião); Tesouros 10 e Joias 10
    (servo/ancião), Leitura 4 (irmão); ministério 3–5 partes de 1–5 min
    (irmãos e irmãs com ajudante; Discurso só irmão); Nossa vida cristã 2–4
    partes de 3–20 min (servo/ancião; Necessidades locais só ancião;
    personalizável com tema) + Estudo Bíblico de Congregação 30 min (dirigente
    servo/ancião, leitor irmão); oração final (irmão batizado).
  - Fim de semana: presidente, orador (da congregação ou nome de fora) e
    leitor de A Sentinela — irmãos batizados; tema editável.
  - Evento da semana (`definir_evento_semana`): visita do superintendente
    (estudo vira discurso dele; no fim de semana ele faz o discurso público,
    estudo 30 min sem leitor e discurso final) e assembleia, congresso ou
    reunião especial (cancelam as duas reuniões).
  - Batizado = data de batismo, ancião/servo ou pioneiro; homem = sexo
    masculino ou ancião/servo. Publicador sem data de batismo ou sem sexo no
    cadastro não aparece para essas partes.
- **Indicadores e som**: 2 indicadores (irmãos batizados), som e microfone
  volante (batizados; irmãs com "Incluir irmãs") por reunião; aparecem nas
  páginas das reuniões. Sugestão em `lib/designacoes/sugestao.ts`: sem parte
  na reunião → menos partes e minutos → menos apoio nas últimas 8 semanas.
- **Campo**: saídas fixas (dia, horário, urbano/rural/alternado a partir de
  uma semana de referência, dirigente fixo opcional) e dirigente por semana
  (irmão batizado).
- **Limpeza**: grupos (pessoa em um grupo só), rodízio semanal a partir de
  `limpeza_config.semana_inicio` na ordem dos grupos; exceção por semana.
- **Situação para partes e famílias** (migração 027; ficha da pessoa e
  `secretario/pessoas/familias`): "Repreendido(a)" e "Não habilitado" não
  recebem partes, apoio nem dirigência (`pessoa_apta`); "Idoso ou limitado"
  recebe poucas (sorteio). Quem monta as designações recebe só `pode_partes`
  e `limitado`, nunca o motivo (decisão: o editor precisa saber que a pessoa
  não recebe partes; entre "não habilitado" e "repreendido" ele não
  distingue). Ao marcar uma das duas, a pessoa sai das designações da semana
  atual em diante (`definir_situacao_partes`). Nas partes do ministério, designado e
  ajudante do mesmo sexo ou da mesma família (trigger `validar_par_parte`).
- **Sorteio** (aba Sorteio, só para quem edita; `lib/designacoes/sorteio.ts`,
  função pura): semanas escolhidas (até 8) e áreas (meio de semana, fim de
  semana — presidente e leitor; o discurso público fica manual —,
  indicadores e som, campo; a limpeza já roda pelo rodízio). Pontos: semanas
  desde a última vez na categoria − partes nas últimas 8 semanas; limitado
  −15 e no máximo uma a cada 4 semanas; ancião/servo com parte em 6 das
  últimas 8 semanas −12 nas partes de estudante; par repetido nas últimas
  26 semanas −10 por vez; pequeno fator aleatório. Mais restritas primeiro;
  quem já tem parte na reunião só entra se não houver outro. Prévia na tela,
  grava com as funções de sempre (regras no banco). Semana não montada usa
  a estrutura padrão (`lib/designacoes/modelos.ts`).

## S-21 (Registro de Publicador de Congregação)

- Modelo oficial em `lib/s21/S-21_T.pdf` (não alterar); uma página = um ano.
- O PDF tem `/AcroForm /Fields` vazio: o gerador registra os campos de texto
  na memória e **desenha** as marcas das caixas (a aparência original fica
  deslocada ao achatar). Mapeamento dos campos documentado em `lib/s21/gerar.ts`.
- Horas = só de campo; abono vai nas observações como "28h LDC" (só no PDF),
  junto da observação do secretário.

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

## Exportação e importação (CSV e JSON)

- **CSV** (planilha): uma linha por pessoa e mês com relatório ou observação do
  secretário. Feito para o Excel em português: UTF-8 com BOM, `;`, CRLF; ano e
  mês em colunas numéricas. Textos iniciados por `= + - @` ganham `'` na frente
  (contra injeção de fórmula); o importador o remove.
- **JSON** (`formato: "baruk-registros"`, `versao`): migração entre instalações
  do Baruk. Leva cadastro (dados do S-21), relatórios e observações do
  secretário; não leva login, funções nem ids de grupo (só o nome).
  Mudança incompatível → incrementar `VERSAO` em `lib/exportacao/json.ts`.
- **Importação** (`/secretario/registros/importar`, só o secretário): o
  navegador lê o arquivo (`lib/importacao`), mostra a prévia e chama a RPC
  `importar_registros` (migração 014) — transação única, com RLS; sem passar
  por Server Action (limite de 1 MB). Regras:
  - pessoa do arquivo → mesma pessoa pelo id (mesma instalação), por nome +
    nascimento ou só pelo nome (marcado "confira"); ou cadastro novo;
  - mês já registrado é **mantido**, salvo se o secretário marcar "Substituir";
    nada é excluído;
  - publicador com horas (antes de nov/2023) vira "Participou", sem horas;
    LDC fora de PR é ignorado (avisos na prévia);
  - na pessoa existente, o JSON só completa sexo e datas em branco;
  - tudo que é gravado leva `importacao_id` (tabela `importacoes`).

## Assistência às reuniões

- Aba Reuniões (secretário): lança por mês, semanas 1 a 5 de meio e fim de
  semana; nenhuma semana é obrigatória. O ícone do campo troca o número por
  uma nota (não houve reunião), que não conta nas médias.
- Média = assistência total ÷ reuniões realizadas, arredondada (`lib/assistencia.ts`).
  A **média anual** soma todas as reuniões do ano de serviço (não é média das
  médias mensais).
- **Leitura da foto da folha (IA, opcional)**: com a IA configurada, aparece
  "Ler foto da folha" (folha S-3-T). O navegador reduz a foto (lado maior
  1568 px, JPEG) e a Server Action `lerFotoAssistencia` chama
  `lib/ia/folha-assistencia.ts`: o modelo principal lê (padrão **Claude Haiku
  5.5**); se a resposta vier inválida, recusada ou com célula incerta, o de
  reserva lê de novo (padrão **Claude Opus 5.5**).
  Saída estruturada (zod): por célula número, sem reunião, vazio ou incerto.
  O painel de conferência preenche só as semanas vazias e pergunta antes de
  substituir valores diferentes; avisa se o mês da folha não bate. Nada é
  salvo sem "Salvar mês"; a foto não é guardada. Testado com 4 folhas reais
  (Haiku: 77/80 células certas, as 3 restantes marcadas como incertas).
  No celular, menu "Tirar foto" (`capture`) / "Escolher da galeria".
  Limites de tempo: 30 s por chamada à IA com 1 nova tentativa (pior caso
  2 min) e 150 s de espera no navegador — nunca fica "Lendo a folha…" sem fim.
- **Exportar S-88 (PDF)**, no rodapé do card "Ano de serviço"
  (`secretario/reunioes/exportar/route.ts`, `lib/s88/gerar.ts`): preenche o
  formulário do modelo (campos nomeados, mapeamento no gerador) e achata. A
  folha tem dois anos: o anterior, se tiver lançamentos, e o escolhido. Mês sem
  reunião realizada fica em branco; "Assistência média por mês" = média anual
  da aba (total ÷ reuniões). O **modelo oficial não está no repositório**: o
  secretário envia o PDF uma vez (tabela `modelos_formularios`, migração 019,
  bytea; conferido pelos nomes dos campos).
- Topo: médias do **mês escolhido** e do ano de serviço dele; em **setembro**,
  também as do ano que acabou de fechar. Sem `?mes=`, abre no mês atual se já
  tem lançamentos; senão, no último mês lançado. As médias anuais ficam
  **escondidas por padrão, exceto em setembro** (menu ⋮ muda; cookie do aparelho).

## Notificações

- **Opcionais e por escolha da pessoa** (card Notificações em Configurações,
  `configuracoes/_notificacoes/`; `/notificacoes` redireciona para lá):
  "Neste aparelho" (Web Push, em cada aparelho) e "por e-mail" (e-mail do
  login). Desligadas até a pessoa ativar; quem não tem login não recebe.
  Canais só aparecem se configurados (`lib/notificacoes/config.ts`,
  `.env.example`): chaves VAPID para push, SMTP para e-mail.
- **O que vai** (`lib/notificacoes/avisos.ts`): dia 1 — lembrete a quem não
  enviou o relatório do mês que fechou; dia 5 — último aviso + resumo ao
  secretário ("6 de 32 ainda não enviaram"). Cada pessoa liga/desliga cada
  aviso e escolhe a hora (7h–22h, padrão 18h; colunas em
  `notificacoes_preferencias`, migração 018). Cadastros criados depois do mês
  não contam. Texto mínimo, sem dados de outras pessoas.
  `notificacoes_enviadas` impede repetição.
- **Agendamento**: pg_cron do Supabase (não Vercel) chama `POST
  /api/notificacoes` **de hora em hora** (minuto 0, UTC) com `Authorization:
  Bearer NOTIFICACOES_SEGREDO`; a rota envia a quem escolheu aquela hora ou uma
  anterior e ainda não recebeu (uma execução perdida não perde o aviso). Configurar uma vez no
  SQL Editor (extensões pg_cron e pg_net ativadas):
  `select public.agendar_notificacoes('https://<app>/api/notificacoes', '<segredo>');`
  Teste manual: a mesma chamada com `?dia=1` ou `?dia=5`, `&hora=22` (todos os
  horários) e, se preciso, `&referencia=AAAA-MM` (mês do relatório; cadastros
  de teste recentes não contam para meses anteriores). Depois, apague de
  `notificacoes_enviadas` as linhas do teste, senão os avisos reais daquele mês
  não saem.
- **Lembretes das funções** (migrações 022 e 023; card "Lembretes da função" em Configurações,
  `configuracoes/_lembretes/`; regras em `lib/notificacoes/funcoes.ts`, envio
  em `lembretes-funcoes.ts`, na mesma rota de hora em hora):
  - Depósito de donativos (semanal; dia e hora): servo de contas.
  - Fechamento de contas (mensal; padrão dia 1, de 5 dias antes até o dia
    10): servo de contas, administrador da conta bancária e secretário; o
    coordenador recebe um aviso só (sem repetições nem insistência).
  - Auditoria trimestral (dia 5 de set, dez, mar e jun; os três meses
    anteriores): servo de contas, secretário e coordenador.
  - Inventário de publicações (mensal; mesmos dias do fechamento, padrão
    dia 1): servo de publicações (migração 023).
  - "Adicionar repetições" (até 10 horários a mais) e "Continuar me lembrando"
    (insistência baixa 12 h, média 6 h, alta 3 h; nunca das 21h às 8h): a
    notificação traz "Já fiz" e "Me lembre de novo" (botões do Android e do
    computador, por `/api/notificacoes/responder` com chave assinada; no
    iPhone, os botões ficam no card). "Já fiz" zera até o próximo ciclo.
  - **Área própria** (migração 024, `notificacoes_preferencias.lembretes_area_propria`,
    vale em todos os aparelhos): no card, o grupo de cada servo (servo de
    contas: depósito, fechamento e auditoria; servo de publicações:
    inventário) tem "Mostrar numa área própria". Ligado, os lembretes saem de
    Configurações e vão para Contas/Publicações (menu) ou, para o secretário,
    para a aba da Visão Congregacional; a notificação passa a abrir a área.
    O interruptor fica **só em Configurações** (a área não tem botão para
    voltar). Os lembretes das outras funções (secretário, coordenador,
    administrador da conta bancária) ficam sempre em Configurações.
  - Sem escolhas gravadas, ligados só para o servo responsável (servo de
    contas nos das contas, servo de publicações no inventário; depósito na
    segunda às 9h); repetições e insistência começam desligadas para todos. Horários anteriores a `ativado_em` ou de mais de 24 h
    atrás não saem atrasados. Teste manual: `?agora=AAAA-MM-DDTHH` (hora de
    Brasília) na rota; as linhas de `notificacoes_enviadas` têm a referência
    `<ciclo>@<hora>`, e o ciclo fica em `lembretes_ciclos` (apagar após o teste).
- Service worker em `public/sw.js` (o arquivo é servido sem cache, `next.config.ts`); ícone da
  barra `public/icones/badge-96.png` (gerado por `scripts/icones/gerar.mjs`).
- Web Push exige **HTTPS**: no celular, teste pelo endereço da Vercel (o
  `http://<IP>` da rede local não recebe notificações). No iPhone, só com o
  Baruk instalado na tela de início.

## Relatório por voz (IA, opcional)

- "Falar o relatório" em Meu relatório (só com a IA configurada e navegador
  com reconhecimento de fala: Chrome/Android, Safari/iPhone; precisa de HTTPS
  e internet). Ouve até a pessoa tocar em Parar, 8 s de silêncio ou 2 min (o
  navegador encerra nas pausas e o app religa, juntando os trechos), com ondas
  na tela. O navegador transcreve e, ao parar, a
  Server Action `interpretarRelatorioFalado` chama `lib/ia/relatorio-falado.ts`
  (texto só, `gerarObjeto` da camada de IA), que devolve participação, horas,
  LDC, estudos, PA, mês e observações (comentários como "passei uma semana
  gripado", sem a palavra observação). **Preenche os campos direto (sem
  etapa de conferir o texto), rola até eles no celular e mostra "Confira se
  seu relatório está correto antes de enviar"; nada é enviado sem a pessoa
  tocar em Enviar.**
- Regras na tela: vale o mês do formulário aberto (padrão: o anterior; "esse
  mês" sem o nome não troca); se falou de outro mês, não preenche e oferece
  abrir o outro. Publicador que fala em horas é marcado PA e precisa
  confirmar ("Não, só participei" desmarca e marca a participação). Horas
  fracionadas viram inteiras; LDC só para PR; observação nova é somada à
  existente. Testado com 10 frases (Haiku), todas certas.

## Assistente de voz (IA, opcional)

- Microfone flutuante no canto inferior direito de toda a área logada (acima
  da barra de abas no celular), só com a IA configurada, cadastro ativo e
  navegador com reconhecimento de fala. Um toque já ouve (4 s de silêncio ou
  45 s encerram); a captura é a mesma do relatório (`_visao/captura-voz.tsx`).
- Fluxo: navegador transcreve → Server Action `interpretarPedido`
  (`app/(app)/_assistente/actions.ts`) → `lib/ia/comandos.ts` (texto +
  **só os comandos e destinos do papel logado** + data de hoje → comando e
  campos, ou uma pergunta curta) → `lib/comandos/resolver.ts` devolve o que
  fazer (`lib/comandos/tipos.ts`): executar, confirmar, "Qual delas?",
  pergunta (a próxima fala responde a ela) ou erro.
- Catálogo em `lib/comandos/catalogo.ts`: comandos (descrição para a IA,
  papéis, como executa, campos zod comuns) e destinos de "ir para". Papéis:
  publicador (todos), superintendente, comissao, secretario. Comando novo =
  entrada no catálogo + caso no resolver + frases de teste.
- **Nomes e datas no código, não na IA**: a IA devolve o nome como foi falado
  e a data (AAAA-MM-DD); `lib/comandos/pessoas.ts` procura no cadastro
  (acentos, "irmã", erros pequenos; nome idêntico vence; vários = "Qual
  delas?"; o SG só procura no próprio grupo). Semana do S-88 = enésima vez
  que aquele dia da semana aparece no mês (`semanaDaData`); sábado/domingo =
  fim de semana se a reunião não foi dita.
- **Confirmação em tudo que grava ou baixa** (diário, S-21, S-88); navegar
  e abrir tela preenchida são diretos e a pessoa salva na tela. O que vai
  para a tela aberta passa pelo `sessionStorage` (`lib/comandos/entrega.ts`,
  nunca no endereço), com evento para a tela que já está aberta:
  "fazer relatório" entrega a fala ao microfone de Meu relatório (que a
  interpreta como sempre); "lançar assistência" preenche a semana em Reuniões
  e avisa o valor anterior. Diário do publicador só no mês marcado PA.
  Downloads são buscados pelo navegador para mostrar o erro da rota, se houver.
- Comandos: ir para uma tela; registrar horas no diário; fazer o relatório;
  lançar assistência; exportar S-21 (pessoa ou todos, ano de serviço);
  exportar S-88; abrir ficha ou registro de uma pessoa. Testado com 26 frases
  (Haiku): 25 certas e "quantos não enviaram?" abre a Visão Congregacional
  (perguntas sobre dados ainda não existem).

## Registrar horas (diário) e modo offline

- `/horas`: lançamentos do dia a dia (texto `1:30`, `1h30`, `2` = horas,
  `45min`; botões − e + de 15 min; nota; LDC para PR). Para PR/PE/MC sempre;
  publicador só no mês marcado "Estou de pioneiro auxiliar" (marca local).
- **Só no aparelho** (`localStorage`, chave por pessoa; `lib/diario.ts`): nada
  vai ao servidor, nem o secretário vê. Cópia manual pelo menu ⋮ (Exportar /
  Importar JSON `baruk-diario`, juntando pelo id).
- **Horas inteiras para o relatório**: total = lançado no mês + sobra do mês
  anterior; o resto (minutos) passa para o seguinte, também por meses sem
  lançamento; campo e LDC em separado. "Meu relatório" mostra o total e o
  botão "Usar", e já marca PA se o mês foi marcado no diário (antes do envio).
- **Offline** (`public/sw.js`, só em produção: registrado como
  `/sw.js?offline=1` por `lib/service-worker.ts`): guarda `/_next/static` e
  `/icones`; `/horas` é rede primeiro e, sem rede, a última cópia. Como o app
  quase nunca carrega `/horas` como página inteira (abre em "/" e troca de
  tela sem recarregar), cada abertura logada pede ao service worker
  (mensagem `guardar-offline`) para baixar `/horas` e os arquivos
  `/_next/static` citados nela. **Sem rede, qualquer página vai para a cópia
  de Registrar horas**: carga inteira → redirecionamento para `/horas`; troca
  de tela dentro do app (pedido RSC, que o Next 16 deixaria esperando a rede
  voltar) → resposta não RSC, e o Next carrega a página inteira. Sem cópia,
  aviso "Sem conexão" explicando que é preciso abrir o app uma vez com
  internet e login. A cópia **continua ao sair** (dá para registrar horas
  offline sem login; o próximo login a substitui). Para testar: build de
  produção, abrir qualquer tela logado e então parar o servidor.
