# Notificações

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md).


- **Área Lembretes** (`/lembretes`, para todos com cadastro; escondida sem
  canal configurado): abas **Relatório** (avisos do relatório mensal),
  **Funções** (lembretes das funções; só para quem tem algum), **Eventos**,
  **Designações**, **Silêncio** e **Histórico** (migração 036; no celular as
  duas últimas ficam no "Mais"). Menu: item "Lembretes" (sino); no computador, cartão
  "Onde você recebe" ao lado; no celular, abas no rodapé e aviso no topo se
  nenhum canal estiver ativo. Código em `app/(app)/lembretes/`
  (`_relatorio/`, `_funcoes/`, `_canais.tsx`). Em Configurações fica só o
  *onde receber*.
- **Eventos** (`eventos_congregacao`): o secretário cadastra tipo, nome
  (obrigatório em "Outro"), data e hora de início (hora opcional), data e hora
  de término (opcionais, para eventos de vários dias) e observação; tipos incluem
  Manutenção do Salão do Reino e Recreação da Congregação (migração 043). Todos
  da congregação veem. Cada pessoa escolhe avisar ou não, **até 3 lembretes**
  (de "no dia" a 180 dias ≈ 6 meses antes: lista pronta em dias, semanas e meses,
  ou "outro número de dias"; coluna `eventos_lembretes`), cada um com a sua hora
  (`eventos_horas`, migração 044; padrão: 1 dia antes, 18h). Envio em `lib/notificacoes/agenda.ts` (tipo `evento`, referência =
  id do evento para o lembrete mais próximo e `id:dias` para os demais): dos
  lembretes já vencidos só o mais próximo do evento sai, então um evento
  cadastrado em cima da hora não dispara os antigos de uma vez. Não avisa evento
  que já começou (se tiver hora).
- **Designações**: resumo semanal por pessoa (tipo `designacoes`, referência =
  segunda da semana) com partes das reuniões (inclui ajudante, leitor,
  indicador, som e microfone), dirigência de saída de campo e limpeza. Domingo
  (semana seguinte) ou segunda (semana atual), hora a escolher; vale até a
  quarta da semana. Só sai se houver algo.
  - **Mudança** (migração 037, mesmo interruptor do resumo): depois do resumo
    (ou da quarta-feira, se ele não saiu), qualquer diferença entre as
    designações de agora e as do último aviso vira "Mudança nas suas
    designações" ("Nova: …. Removida: …."). A tabela `designacoes_avisadas`
    guarda a foto (pessoa, semana, itens) e só a chave secreta a lê. Um aviso
    por execução horária no máximo; edições feitas aos poucos podem gerar mais
    de um aviso (sem espera/debounce por enquanto).
  - **Saída de campo** (interruptor "Lembretes da saída de campo"): na véspera
    (tipo `designacoes_vespera`), a partir da hora escolhida (padrão 18h), com o
    território designado; e depois da saída (tipo `territorio_registro`: 2 h após o
    início e, se ainda não houver registro, no dia seguinte às 9h) para registrar o
    território trabalhado em `/campo-territorio`. Reuniões, limpeza,
    indicadores e som ficam de fora: o dia fixo das reuniões não está cadastrado.
  - **Visita do superintendente** (tipo `visita_campo`, migração 054): no dia em que começa a semana da visita (e enquanto não houver
    saída avulsa), o superintendente de serviço e os editores de designações recebem o aviso para montar a programação de campo da
    semana (as saídas normais ficam anuladas). Usa a mesma opção e o mesmo horário do aviso dos editores.
  - **Editores de Designações** (tipo `designacoes_editor`): de quinta-feira em
    diante, se a semana seguinte não tem nenhuma parte com designado (e não é
    assembleia, congresso ou reunião especial). Interruptor e hora só aparecem
    para quem é editor.
- **Não houve campo** (migração 040) encerra o aviso "Registre o território trabalhado" da saída.
- **Lembrete avulso do secretário** (`lib/notificacoes/avulso.ts`, botão "Lembrar
  quem não enviou" na Visão Congregacional): avisa agora quem ainda não entregou o
  relatório do último mês fechado ou do mês em andamento. Respeita canais, silêncio e
  pausa de cada pessoa; no máximo um por pessoa por dia (`lembrete_avulso`, referência
  "AAAA-MM@data"); informa quantos foram avisados e quantos não têm como receber.
- **Contato de Manutenção** (migração 039; função de servo designada pelo
  **coordenador**; aba **Manutenção** da área Lembretes, só para ele;
  `lib/notificacoes/manutencao.ts`): `manutencao_lembretes`. Os **semestrais nascem dos
  congressos** cadastrados em Eventos: *pós-congresso* (aviso no dia seguinte, vence 1 mês
  depois) e *6 meses depois* (aviso 14 dias antes do vencimento) — gerados por
  `gerar_manutencao_congresso` (na rota de hora em hora e ao abrir a aba), só de
  congressos de até 30 dias atrás em diante; mudar a data do congresso depois não refaz
  as datas (exclua e recadastre). O contato cria **lembretes personalizados** (objeto/alvo,
  serviço, vencimento, data do lembrete), conclui e reabre. Avisos a partir das 9h:
  no dia do lembrete, no vencimento e 7 dias depois (atrasada), só o mais recente.
  Fichas de trabalho e grupos de manutenção: futuro (roadmap).
- **Silêncio** (`lib/notificacoes/silencio.ts`, aplicado em `entrega.ts`, vale
  para todos os avisos): "Não perturbe" por horário (pode passar da meia-noite)
  e pausa até uma data. Aviso em silêncio não é reservado: sai na execução
  seguinte se ainda valer.
- **Histórico**: a pessoa lê as próprias linhas de `notificacoes_enviadas`
  (policy da 036).
- **Opcionais e por escolha da pessoa** (card Notificações em Configurações,
  `configuracoes/_notificacoes/`; `/notificacoes` redireciona para lá):
  "Neste aparelho" (Web Push, em cada aparelho) e "por e-mail" (e-mail do
  login). Desligadas até a pessoa ativar; quem não tem login não recebe.
  Canais só aparecem se configurados (`lib/notificacoes/config.ts`,
  `.env.example`): chaves VAPID para push, SMTP para e-mail.
- **O que vai** (aba Relatório; `lib/notificacoes/avisos.ts`): dia 1 — lembrete a quem não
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
- **Lembretes das funções** (migrações 022 e 023; aba Funções,
  `lembretes/_funcoes/`; regras em `lib/notificacoes/funcoes.ts`, envio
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
  - **Pedidos de publicações e arquivo** (migração 039, mesmo esquema de horários,
    repetições e insistência): *pedido mensal* (padrão dia 10 do próprio mês) e
    *pedido anual* (mês à escolha, padrão setembro, dia 1) para o servo de
    publicações **e o superintendente de serviço** (que o supervisiona; ambos já
    vêm ligados); *arquivo da congregação* (todo **janeiro**, padrão dia 5) para o
    secretário. Os anuais usam a coluna `lembretes_funcao.mes` (o arquivo é sempre
    janeiro) e a referência do ciclo é "AAAA-MM". Os **dias exatos dos pedidos são
    um palpite** (a congregação ajusta na aba Funções).
  - **Sem área própria por servo**: a "área própria" da migração 024
    (Contas/Publicações no menu, abas do secretário, interruptor em
    Configurações) foi substituída pela aba Funções; `/contas`, `/publicacoes`
    e `/secretario/contas|publicacoes` redirecionam para `/lembretes/funcoes`
    (`next.config.ts`) e a notificação abre essa aba. A coluna
    `notificacoes_preferencias.lembretes_area_propria` ficou sem uso.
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

