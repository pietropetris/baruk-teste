# Testemunho público

Carrinhos, displays e mesas de publicações (migração 053). Regras gerais no [CLAUDE.md](../CLAUDE.md).

## O que existe

- **Equipamentos** (`tp_equipamentos`): cada carrinho, display ou mesa. O **superintendente de serviço** cadastra, altera e exclui,
  conforme a quantia real; grupo de campo opcional (sem grupo = da congregação toda). **Status**: disponível ou **em manutenção**
  (indisponível para uso; motivo curto, sem dados pessoais); o SS e o **servo de territórios** mudam o status. Ao pôr em manutenção,
  o app avisa em quantos horários já marcados vai faltar unidade (`tp_definir_status`).
- **Pontos** (`tp_pontos`, tela Pontos): pontos de testemunho público no mapa, **azuis**. Criam e editam o SS, o servo de territórios
  e os SGs (`tp_pode_pontos`). Aparecem nos mapas de Territórios (editar, mapa geral e mapa de leitura/campo), com o botão
  **Ocultar/Exibir pontos de TP** no menu de três pontos, para quando ficam perto de alguma casa (`lib/tp/camada.ts`).
- **Horários** (`tp_turnos` + `tp_turno_pessoas`): cada horário tem **um ponto, uma ferramenta, de 1 a N unidades e até duas pessoas**.
  Três formas:
  - **uma data** (avulso, fora de saída de campo);
  - **dentro de uma saída de campo** (`saida_id` + `semana`; vários horários na mesma saída, cada um com a sua dupla);
  - **fixo** toda semana (ex.: irmãos A e B, carrinho 1, ponto 3, toda segunda das 18h às 19h), com vigência (`vigencia_desde`/`vigencia_ate`).
- **Novo horário** (aba Horários): escolha **Uma data** (dá para adicionar outras datas avulsas de uma vez; cada uma vira um horário igual),
  **Fixo toda semana** (recorrente, com vigência) ou **Em saída de campo** (só as saídas que valem na semana; ver `docs/designacoes.md`).
  A aba Horários fixos continua listando e alterando os fixos.
- **Quem designa**: quem designa territórios (`pode_designar_territorio`: editores da área Campo e quem cuida dos territórios).
  Todos da congregação veem os horários.
- **Telas** (menu "Testemunho público", abas): Horários (`/testemunho-publico`, só testemunho público: a semana em linhas por dia, "Adicionar" em cada dia e o painel
  "Novo horário" ao lado no desktop, em tela cheia no celular; modos "Uma data" e "Em saída de campo"), Horários fixos (`/testemunho-publico/fixos`, os recorrentes por dia da semana,
  com o mesmo painel), Equipamentos (`/testemunho-publico/equipamentos`) e Pontos (`/testemunho-publico/pontos`). As saídas de campo e o testemunho público dentro delas
  se criam em Editar programação (`/campo/programacao`, a partir de Designações → Campo).

## A conta das unidades (não pode faltar)

`tp_salvar_turno` confere, em cada dia afetado (a data, ou as próximas 12 semanas do dia de um fixo), quantas unidades da ferramenta
estão em uso ao mesmo tempo (`tp_ocupacao`, o pior instante da janela) contra as **disponíveis** (fora de manutenção). Se não
couber: primeiro tira **unidades extras** dos outros horários que coincidem (sempre mantendo 1 para cada um), depois as extras do
próprio horário; só recusa se nem com 1 unidade para cada horário houver o bastante ("Faltam carrinhos…"). A resposta diz quantos
outros horários perderam extras. Cada horário usa 1 unidade; mais de uma só quando sobram (típico de congregação pequena).

## Decisões

- As unidades são contadas, não identificadas: o horário reserva "quantas", não "o carrinho 3". O grupo do equipamento é só
  informativo por enquanto.
- Escrever só pelas funções `tp_*` (as tabelas só leem para a congregação); `tp_pontos` só se lê por `tp_pontos_lista`.
- Limites conhecidos: a quantidade extra de um horário fixo vale para todas as semanas (reduzir um extra reduz em todas); o horário fixo é
  conferido nas próximas 12 semanas; excluir um equipamento é recusado se faltar unidade em horários já marcados; apagar um ponto que
  tem horários exige quem designa. Tudo é feito com uma trava por congregação (sem duas designações ao mesmo tempo).

## Vários equipamentos por horário e ocasião (migração 057)

- Um horário usa **carrinhos, displays e mesas ao mesmo tempo**, cada tipo com a sua quantidade (`tp_turno_itens`; `tp_turnos.tipo` e
  `quantidade` deixaram de existir, os horários antigos viraram um item). Nos formulários, os três cartões de equipamento ficam no topo, cada um com
  o seu contador (0 = não usa); o ponto escolhido desliga os tipos que ele não aceita. Não há mais o campo "quantos equipamentos".
- A conta de unidades é feita por tipo (`tp_ocupacao`, `tp_faltas`): se faltar um tipo, as unidades extras de outros horários são tiradas primeiro.
- **Ocasião** (`tp_turnos.ocasiao`, só no horário avulso; `saidas_campo.descricao` na saída avulsa, no lugar do antigo "Motivo"): texto curto como
  "Campanha, evento…". `saidas_campo.visita` marca a saída avulsa como programação da visita do superintendente: em Horários ela ganha o rótulo
  "Visita".

## Tipos de trabalho do ponto (migração 056)

- Cada ponto aceita um ou mais tipos: carrinho, display e/ou mesa de publicações (`tp_pontos.ferramentas`; os pontos antigos aceitam os três).
  Ao criar ou alterar o ponto no mapa (`/territorios/pontos`), marque os tipos. Tocar no ponto azul, em qualquer mapa, abre um balão com o nome e os
  tipos de trabalho que se pode fazer ali.
- `tp_salvar_turno` recusa um horário com um equipamento que o ponto não aceita; nos formulários, o ponto escolhido desliga esses equipamentos.
  Tirar um tipo de um ponto que já tem horários com ele é recusado.

## Dentro da saída de campo (migração 056)

- Dá para incluir testemunho público já na criação (ou alteração) da saída: os períodos ficam como rascunho no formulário e são gravados junto com a
  saída. Se algum período for recusado, a saída fica salva e a tela mostra o que falhou.
- Uma saída (fixa ou avulsa) pode ter períodos de testemunho público (`tp_turnos.saida_id`). Em saída **fixa** o período se repete toda semana
  (`fixo = true`); em saída **avulsa** vale na data dela. Ficam ligados à linha de menor id do encontro; ao excluir uma linha de um encontro, passam
  para outra (`saidas_campo_guardar_tp`), e ao excluir a saída o TP dela some (`on delete cascade`).
- O período fica dentro do horário da saída (início até início + duração), começa em múltiplos de 15 min e dura no mínimo 15 min.
- Mais de um equipamento/local ao mesmo tempo só se houver unidades livres (a conta considera os outros arranjos de TP). Com **uma só unidade
  livre**, todos os períodos da saída usam o mesmo ponto.
- Saída anulada na semana (visita, congresso, assembleia) não ocupa equipamento nem aparece (`tp_vale_no_dia`). Mudar dia, horário, duração ou data
  da saída acerta o TP ligado, ou é recusado se ele ficar fora do horário.
- "Editar programação" lista fixos e avulsos de hoje em diante (`tp_programacao`). Quem edita saídas (área Campo das designações) e quem designa TP
  (`pode_designar_territorio`) veem as partes que podem editar.
