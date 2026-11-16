# Roadmap do Baruk

Atualizado em 12/11/2026. Regras e convenções em vigor: [CLAUDE.md](../CLAUDE.md);
princípios do projeto: [decisoes.md](decisoes.md).

## Feito

- Relatório mensal do publicador (mês anterior ou atual), pioneiro auxiliar
  marcado no mês, abono de horas (LDC) do pioneiro regular.
- Visão Congregacional (Geral / Por categoria, subtotais copiáveis), "Meu Grupo"
  do superintendente.
- Congregações e pessoas separadas de usuários; convite por e-mail e definição
  de senha.
- Área do secretário: Pessoas da Congregação, Grupos de Campo, Registros.
- Registros de Publicador: lista com métricas (participações, horas e médias,
  inativo calculado), ficha anual, edição por mês e "Editar todos",
  observações do secretário, metas do pioneiro regular.
- Backup diário do banco (estrutura, dados e logins) num .7z com senha no
  Google Drive, por GitHub Actions num repositório privado (16/10/2026).
- Migrações aplicadas pela Supabase CLI (`db push`), a partir da base 000;
  a base foi testada num projeto vazio em 16/10/2026 (cria tabelas, funções
  e RLS sem erros). Para aplicar num projeto que não é o ligado à CLI:
  `npx supabase db push --db-url '<endereço do Session pooler>'`.
- Campos do S-21 no cadastro e exportação dos registros: S-21 em PDF, CSV
  (Excel) e JSON (migração entre instalações) — uma pessoa ou várias,
  período em anos de serviço.
- Telefone, endereço (com data da última alteração) e contato de emergência
  na ficha da pessoa e Lista de contatos (cópia e exportação em PDF, CSV e
  Word), só para o secretário.
- Aba Reuniões: assistência por semana (meio e fim de semana), médias do mês
  e do ano de serviço, resumo anual como no S-88.
- Notificações opcionais (Web Push e e-mail por SMTP): lembrete do relatório
  no dia 1 e no dia 5, resumo de pendências ao secretário no dia 5; cada pessoa
  escolhe quais avisos recebe e a que horas; pg_cron do Supabase de hora em hora.
- Leitura da foto da folha de assistência (S-3-T) por IA, módulo opcional:
  Haiku 5.5 com Opus 5.5 de reserva, conferência antes de salvar.
- Camada de provedor de IA (`lib/ia/`): Claude pela biblioteca oficial;
  OpenAI, Gemini e serviços compatíveis pela AI SDK, escolhidos por variáveis
  de ambiente.
- Importação de registros (JSON do Baruk e CSV) com prévia, casamento de
  pessoas e conflitos; gravação numa transação, com rastro em `importacoes`.
- Código no GitHub (repositório privado `baruk-dev`) com a Vercel ligada a ele:
  cada `git push` na `main` publica em produção (17/10/2026).
- Registrar horas (`/horas`): diário do dia a dia só no aparelho, sobra de
  minutos para o mês seguinte, opção de pioneiro auxiliar, cópia em JSON e
  total sugerido em Meu relatório; abre sem internet (service worker). Fica
  com Meu relatório numa área com abas (19/10/2026).
- Exportação do S-88 em PDF na aba Reuniões; o modelo oficial é enviado pelo
  secretário e guardado no banco (migração 019), fora do repositório (19/10/2026).
- Relatório por voz em Meu relatório (IA opcional): fala transcrita pelo
  navegador, IA preenche participação, horas, estudos e observações, com
  confirmação de pioneiro auxiliar; nada é enviado sem conferir (20/10/2026).
- Reuniões: médias em grade no celular e opção de esconder as anuais (ou só em
  setembro); seletor de mês compartilhado; abas e cabeçalho ajustados para
  celular e tablet.
- Assistente de voz (IA opcional): microfone flutuante em toda a área logada;
  a IA recebe só os comandos do papel logado e devolve comando e dados; nomes
  e datas resolvidos no código; confirmação em tudo que grava ou baixa. Abre
  telas, registra horas no diário, abre Meu relatório preenchido e Reuniões
  com a semana preenchida, exporta S-21 e S-88, abre ficha ou registro de
  uma pessoa (20/10/2026).
- Administração em dois níveis (migração 020): administrador da instalação
  cria congregações e define o coordenador; o coordenador designa secretário,
  SS e SGs e convida pessoas; acúmulo de funções com confirmação; histórico
  das designações (24/10/2026).
- Barra lateral no desktop; Configurações com modo escuro (claro, escuro ou
  automático) e Privacidade: "Como o Baruk usa seus dados", Termos de uso
  (preliminar) e pedido de exclusão de dados ao administrador da instalação
  (migração 021) (25/10/2026).
- Servo de contas (pelo secretário), servo de publicações (pelo SS) e
  administrador da conta bancária (pelo coordenador), com os lembretes das
  contas: depósito semanal, fechamento mensal e auditoria trimestral, com
  repetições e "continuar me lembrando" (migração 022) (25/10/2026).
- Lembrete mensal do inventário de publicações para o servo de publicações,
  no mesmo esquema (migração 023) (25/10/2026).
- Área própria opcional para os lembretes do servo de contas e do servo de
  publicações (item Contas/Publicações no menu; aba na Visão Congregacional
  para o secretário), escolhida em Configurações (migração 024) (27/10/2026).
  Substituída em 10/11/2026 pela área Lembretes para todos (abas Relatório,
  Funções e Eventos).
- Designações (migrações 025 e 026): reunião do meio e do fim de semana (com
  visita do superintendente e semanas de assembleia, congresso ou reunião
  especial), reuniões de campo (saídas fixas, alternadas e dirigente fixo),
  limpeza do Salão (grupos em rodízio) e indicadores, som e microfone volante
  (com sugestão); até 3 Editores de Designações. Montagem manual (05/11/2026).

- Territórios: casas (migração 030) e quadras (urbano) / partes internas (rural) com as casas dentro, em sequência (migração 031); "não visitar" restrito a SS, servo de territórios e SGs (06/11/2026).
- Territórios, designação por saída de campo (migração 033): sequência automática das quadras/partes por tipo de local, ciclo por território e "Trabalhei outro território" com motivo e estado das casas (06/11/2026).
- Dirigente de campo (interruptor na ficha), Territórios para dirigentes e SGs só para ver, "não visitar" pelos SGs e histórico simples/completo (migração 034) (06/11/2026).
- Designações: aba Sorteio escondida, seletor "Semana de" com calendário, "Montar/editar múltiplas semanas" e Semana Especial com horário personalizado (migração 035) (06/11/2026).
- Exportação das designações em PDF e JPEG: reunião do meio de semana (duas por folha, com indicadores e som), com o layout do Baruk (06/11/2026).
- Territórios, etapa 2: localização, imagem aérea e casas; território visível para dirigentes, quadras e partes (06/11/2026).
- Área Lembretes para todos (migração 036): abas Relatório, Funções, Eventos (o secretário cadastra; aviso por pessoa, no dia ou 1, 2 ou 7 dias antes), Designações (resumo semanal por pessoa: partes, dirigência de campo e limpeza; domingo ou segunda), Silêncio (não perturbe por horário e pausa até uma data) e Histórico dos avisos recebidos (10/11/2026).

- Lembrete avulso do secretário a quem não entregou o relatório; lembretes de pedido mensal e anual de publicações (servo de publicações e SS) e do arquivo da congregação em janeiro (secretário); função **Contato de Manutenção** (designada pelo coordenador) com manutenções semestrais geradas pelos congressos e lembretes personalizados; esqueleto do painel de Integrações em `/instalacao/integracoes` (migração 039) (12/11/2026).

## Próximos passos

- [ ] **Designações, próximos passos**: lembretes além do resumo semanal
      (que já existe, ver Lembretes acima); exportar ou
      imprimir o quadro de anúncios; completar sexo e data de batismo dos
      publicadores no cadastro (sem eles, a pessoa não aparece nas partes de
      irmãos ou de batizados). Decidir à parte: preencher a estrutura das
      partes a partir da apostila baixada do jw.org no navegador (só números e
      tipos, sem texto; ver os termos de uso).

- [ ] **Avisos de designações (migração 037, escrita e ainda não aplicada)**:
      aplicar com `npx supabase db push` e testar mudança, véspera e aviso ao
      Editor. Faltam: cadastrar o dia e a hora fixos das reuniões para a véspera
      das partes, da limpeza e de indicadores e som; espera (debounce) no aviso
      de mudança.
- [ ] **Manutenção, próximos passos**: **fichas de trabalho** (serviço, responsáveis, materiais, registro do que foi feito) e **grupos de manutenção** (equipes que executam cada manutenção) ligados aos lembretes do Contato de Manutenção; hoje só há os lembretes. Conferir os dias dos pedidos mensal/anual e o mês do pedido anual com a congregação.
- [ ] **Painel de Integrações (próxima etapa)**: hoje é só um esqueleto que mostra o que está ligado por variável de ambiente. Falta o administrador da instalação conectar IA, e-mail (SMTP) e WhatsApp pelo painel, o que exige guardar credenciais criptografadas no servidor (cofre, chave mestra em variável de ambiente, nunca no repositório), teste de conexão e envio de teste, e a API oficial do WhatsApp (Cloud API).
- [ ] **Exportação das designações, próximos passos**: replicar o modelo do meio de
      semana para fim de semana (até 5 reuniões por folha, com indicadores e som),
      campo (um mês por folha, em tabela, sem territórios), limpeza (mais de um mês
      por folha) e indicadores e som; ver `docs/designacoes.md`.
- [ ] **Personalizar o layout das exportações (futuro)**: um sistema para editar o
      layout dentro do Baruk (cores, medidas, o que aparece) ou importar um layout
      personalizado; `lib/designacoes/exportacao/modelo.ts` já concentra as medidas
      e cores, e o desenho é separado por área.
- [ ] **Conferir a publicação na Vercel** depois do push de 779b6fb (notificações
      de hora em hora, Registrar horas, S-88) e se o `agendar_notificacoes` já
      foi rodado no banco.
- [ ] **Testar Registrar horas offline no celular** pelo endereço da Vercel
      (HTTPS): abrir uma vez com internet e depois sem conexão; no iPhone, com o
      app instalado na tela de início.
- [ ] **Assistente de voz, próximos passos**: testar no celular pelo endereço
      da Vercel (Android e iPhone), com voz de verdade (no PC só foi testado com
      reconhecimento simulado); conferir um lançamento no diário por voz com um
      pioneiro (o caminho de confirmação do diário não foi exercitado na tela).
      Depois (decidir à parte): perguntas sobre os dados ("quantos não
      enviaram?"), que mandam números da congregação à IA; mais comandos
      (ex.: marcar PA no diário, abrir um mês da Visão Congregacional).
- [ ] **Relatório por voz no celular**: testar pelo endereço da Vercel (HTTPS)
      no Android e no iPhone; depois, voz também em Registrar horas.
- [ ] **Lembretes das contas no celular**: testar pelo endereço da Vercel os
      botões "Já depositei" / "Me lembre de novo" no Android e a resposta pelo
      card no iPhone (que não mostra botões na notificação).
- [ ] **Área do servo de contas (futuro)**: guardar os arquivos das contas
      (folhas de registro, recibos, extratos, relatórios, comprovantes) para a
      auditoria; o sistema oficial continua no jw.org. Decidir quem vê e onde
      ficam os arquivos (dados sensíveis, custo de armazenamento).
- [ ] **Servo de publicações**: já tem o lembrete do inventário mensal
      (migração 023); definir se precisa de mais (pedidos? estoque?).
- [ ] **WhatsApp (futuro)**: relatório por mensagem ou áudio pela API oficial
      (WhatsApp Cloud API: conta Meta Business, número próprio, webhook);
      reaproveita a interpretação de `lib/ia/relatorio-falado.ts`.
- [ ] **Registrar horas, próximos passos**: cronômetro; metas do mês (PA/PR);
      assistência offline (fila de envio e contador na reunião).
- [ ] **Testar o e-mail dos lembretes** (SMTP do cPanel): marcar "Receber por
      e-mail" e simular um envio com `?dia=5&hora=22&referencia=AAAA-MM`;
      apagar depois as linhas de teste de `notificacoes_enviadas`.
- [ ] **Backup no repositório privado**: trocar `runs-on` para `ubuntu-24.04`,
      como no modelo `docs/backup/backup.yml`.
- [ ] **Testar a restauração do backup** num projeto descartável (o backup
      diário já roda: GitHub Actions num repositório privado → Google Drive,
      30 dias; ver [backup/LEIAME.md](backup/LEIAME.md)).
- [ ] **Testar a leitura da folha com OpenAI e Gemini** (e um modelo aberto)
      usando o teste das 4 folhas; anotar acertos e custo de cada um. Hoje só
      o Claude foi testado.
- [ ] **Teste padrão da IA no projeto**: transformar o teste das folhas num
      script do repositório que roda com fotos guardadas **fora** dele.
- [ ] **Notificações, próximos passos**: prazo do relatório configurável por
      congregação (hoje dias 1 e 5 fixos); resumo do SG para o próprio grupo;
      lembrete de lançar a assistência; aviso dentro do app (sino com avisos)
      para quem não ativa notificações.
- [ ] **Página "Recursos opcionais"** na área do secretário: o que existe (IA,
      e depois notificações, WhatsApp…), se está ligado e o que falta.
- [ ] **IA aberta ou gratuita como opção**: modelos abertos num computador da
      congregação (Ollama) ou serviços baratos (OpenRouter, Groq); pesar a
      qualidade com letra à mão e o uso dos dados para treino nos planos
      gratuitos.
- [ ] **Relatórios permanentes no banco** — remover a policy `relatorios_delete`
      (o app já não oferece excluir).
- [ ] **Administração, próximos passos**: assistente de voz com os destinos
      Administração e Instalação; remover o administrador da instalação pelo
      app (hoje só por SQL); decidir se o SG continua também com o secretário.
- [ ] **Ferramentas do Claude Code, próximos passos** (já existem: hooks de
      commit e push, skill `/migracao`, agente `revisor-rls`; ver CLAUDE.md).
      Criar quando a hora chegar:
      - hook de **início de sessão** (`SessionStart`): `git fetch` e aviso se a
        `main` está atrás/à frente do GitHub ou se há migração pendente — quando
        a alternância entre os dois PCs voltar a causar esquecimento de pull;
      - hook de **cores**: avisar classe de cor fora do bloco do modo escuro ou uso
        de `dark:` — na próxima tela com cor de status nova;
      - skill **`/verificar`** (tsc, eslint, build, produção na 3005, limpar
        `.next/dev` se o dev servir arquivo antigo) e **`/celular`** (produção e
        IP do Wi-Fi para testar no celular) — quando os testes manuais pesarem;
      - skill **`/publicar`** (pull, verificação, migrações, commit, push e
        conferência das notificações) — junto com a anterior;
      - skill **`/teste-ia`** — ao fazer o "Teste padrão da IA no projeto" acima;
      - agente **revisor de privacidade (LGPD)**: confere se `/privacidade`
        precisa mudar quando o app passa a guardar ou enviar dados novos — no
        próximo recurso com serviço externo (ex.: WhatsApp);
      - agente **testador de telas**: percorre as telas por papel, claro/escuro,
        desktop/celular — quando houver muitas telas para conferir a cada mudança.
- [ ] **Habilitações na congregação** — discursante (local/externo), leitor,
      presidente, indicador etc.: tabela própria, separada de `funcoes`
      (funções = privilégios no app; habilitações = designações possíveis).
- [ ] **SMTP próprio** no Supabase (Resend, Brevo…) — o serviço padrão só
      entrega para e-mails da equipe do projeto.
- [ ] **Banco real separado** quando o primeiro irmão que não é testador
      começar a usar: o projeto atual do Supabase continua sendo o de
      desenvolvimento e testes. O futuro banco real **já existe**: o projeto
      vazio usado no teste da base (só estrutura, sem dados). Para ativá-lo:
      reativar no painel se estiver pausado (projetos gratuitos pausam após
      uma semana sem uso); aplicar as migrações pendentes com
      `npx supabase db push --db-url '<endereço do Session pooler>'`; criar a
      congregação e o primeiro secretário; configurar Auth (URL do app,
      redirects, SMTP); e trocar as variáveis de **Production** na Vercel
      para as chaves dele.
- [ ] **Testar Territórios no celular** (Vercel): capitães (compartilhar e marcar), cartão em PDF (mapa e X de "não visitar") e uso offline (baixar, desligar a rede, registrar e reconectar); ver [territorios.md](territorios.md). Feitos em 12/11/2026: capitães (migração 038), cartão em PDF, uso offline, lembretes ao dirigente e atalho no menu.
- [ ] Módulos futuros: discursos em outras congregações; várias
      congregações usando o app.

## Fase de distribuição (futuro)

Só quando outras congregações forem instalar o Baruk ([decisoes.md](decisoes.md)):

- Repositório público com histórico limpo, `LICENSE` (AGPL-3.0), README,
  aviso de projeto não oficial e `SECURITY.md`. Antes, criar o agente
  **auditor do repositório público** (Claude Code): varre código e histórico
  atrás de dados reais, credenciais, nomes de congregação fixos e formulários
  oficiais, e lista o que limpar.
- Modelo do S-21 fornecido por cada instalação (não redistribuir o PDF oficial):
  usar a mesma tabela `modelos_formularios` do S-88 e tirar `lib/s21/S-21_T.pdf`
  do repositório.
- Configuração inicial sem SQL (congregação, primeiro secretário, modelos),
  guia de instalação, botão de deploy e alternativa em Docker.
- Instalação compartilhada: administrador da instalação (sem acesso aos dados
  das congregações) e registro de uso para rateio de custos.
- Federação entre instalações: chaves por instalação, mensagens assinadas e
  com aceite, começando pela transferência de publicador.
- Módulos opcionais: notificações, login por código ou biometria, IA,
  WhatsApp, modo sem internet.

## Decisões em aberto

- **Metas de pioneiro especial e missionário em campo** — hoje não há meta nem
  métricas para eles (a de 600 h é só do PR).
- **S-21 editável** — o PDF sai com os campos achatados (fixos). Oferecer uma
  versão editável para uma pessoa e um ano?
- **Exportar S-21 pela comissão e pelos SGs** — hoje só o secretário exporta.
- **Inativo na Visão Congregacional** — deve deixar de contar nos totais ou na
  lista de pendentes?
- **Dados do S-21 fora do alcance do próprio publicador** — no app ele não os
  vê, mas a API permite ler a própria linha de `pessoas`. Mover para tabela
  própria (como `observacoes_registro`) se for preciso.
- **Observações do publicador e SGs** — o app não mostra ao SG, mas o RLS de
  `relatorios` permite a leitura pela API.
- **Link de convite vencido com sessão aberta** — o aviso não aparece para quem
  já está logado (vai direto para o início).
- **Janela de "Participações"** — só meses fechados (o mês em andamento não
  conta). Incluir o mês atual quando já enviado?
- **PR que começa no meio do ano** — requisito de 600 h integral ou proporcional?
- **Contatos para o SG e na exportação** — hoje só o secretário vê telefone,
  endereço e contato de emergência; o SG precisaria deles? Levar no JSON de
  migração? Preencher o endereço pelo CEP (serviço externo, ex.: ViaCEP)?
- **Assistência para a comissão** — hoje só o secretário vê, lança e exporta o
  S-88. O coordenador ou quem conta a assistência deveria lançar?
- **Página inicial do publicador** — quem não é secretário abre em Registrar
  horas; para o publicador que não é pioneiro, talvez Meu relatório seja melhor.
- **Média anual no S-88** — o campo "Assistência média por mês" sai com a média
  anual da aba (total ÷ reuniões). Confirmar se é o que o formulário pede ou se
  é a média das médias mensais.
- **Documentos próprios** (como os do TSWimp) — montar os formulários no app em
  vez de preencher os PDFs oficiais.
- **Desfazer uma importação** — os dados guardam `importacao_id`; falta a
  tela (e decidir o que fazer com meses editados depois).
- **Corrigir mês antigo de quem hoje é PR** — confirmar que o comportamento atual
  (secretário escolhe o tipo livremente) atende.

## Próximos passos (definidos em nov/2026)

1. **2FA dos anciãos** — feito com app autenticador (docs/2fa.md). Falta a **passkey**
   (biometria / senha do aparelho) como segundo fator.
2. **Território offline para qualquer publicador** — pacote mínimo (limite, quadras, casas,
   "não visitar"), cifrado, com prazo e atualização por versão; baixar ao ser designado ou
   compartilhado e, fora disso, qualquer publicador pode baixar. Exige abrir a leitura de
   Territórios no banco para todos os publicadores (sem observações). PWA no iPhone
   (o Safari apaga dados sem uso por ~7 dias).
3. **Dados pessoais em modo escolhido pela congregação** (lembrete para decidir depois):
   - Modos: **nuvem** (banco, protegido por RLS e 2FA) e **criptografia ponta a ponta**
     (o banco guarda só texto cifrado; a chave fica nos aparelhos dos anciãos). **Local
     total** ficou de fora por ora, mas a camada de acesso aos dados sensíveis deve nascer
     pronta para um terceiro adaptador.
   - Escopo: tudo o que for pessoal e sensível, menos o nome e o que as outras áreas usam
     (sexo, batismo e situação alimentam regras de designação e o S-21). Fazer antes o
     levantamento campo a campo; cuidar do S-21 se algum desses campos ficar cifrado.
   - Chave: digitada/recebida **uma vez por aparelho** (de outro ancião, por QR/código),
     guardada como chave não exportável e liberada por biometria/senha do aparelho; frase
     de recuperação guardada pelo coordenador; trocar a chave quando um ancião sair.
   - Quem escolhe: o administrador da instalação define os modos permitidos e o
     coordenador escolhe; migração assistida, com cópia antes de apagar.
   - Decisão pendente: servo ministerial que é SG lê dados de registro do grupo.
