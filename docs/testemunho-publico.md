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
- **Telas** (`/testemunho-publico`, menu "Testemunho público", abas): Horários (semana), Horários fixos, Equipamentos e Pontos.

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
