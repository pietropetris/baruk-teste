# Roadmap do Baruk

Atualizado em 16/10/2026. Regras e convenções em vigor: [CLAUDE.md](../CLAUDE.md);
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

## Próximos passos

- [ ] **Minhas horas, próximos passos**: cronômetro; metas do mês (PA/PR);
      assistência offline (fila de envio e contador na reunião).

- [ ] **Publicar as notificações na Vercel** (`npx vercel --prod`): o pg_cron já
      chama a rota de hora em hora (018), mas a versão publicada ainda é a de
      envio diário, sem as escolhas e horários de cada pessoa. Conferir se o
      `agendar_notificacoes` já foi rodado no banco.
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
- [ ] **Painel de administrador** — o coordenador define secretário, SS e outras
      funções (hoje via SQL; ver `definir_secretario()` na migração 008).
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
- [ ] Módulos futuros: partes das reuniões, saídas de campo, territórios,
      discursos em outras congregações; várias congregações usando o app.

## Fase de distribuição (futuro)

Só quando outras congregações forem instalar o Baruk ([decisoes.md](decisoes.md)):

- Repositório público com histórico limpo, `LICENSE` (AGPL-3.0), README,
  aviso de projeto não oficial e `SECURITY.md`.
- Modelo do S-21 fornecido por cada instalação (não redistribuir o PDF oficial).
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
- **Assistência para a comissão** — hoje só o secretário vê e lança. O
  coordenador ou quem conta a assistência deveria lançar? Exportar o S-88?
- **Desfazer uma importação** — os dados guardam `importacao_id`; falta a
  tela (e decidir o que fazer com meses editados depois).
- **Corrigir mês antigo de quem hoje é PR** — confirmar que o comportamento atual
  (secretário escolhe o tipo livremente) atende.
