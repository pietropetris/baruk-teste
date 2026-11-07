# Designações (migração 025)

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md).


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
- **Dirigente de campo** (migração 034): o dirigente da saída (semana e fixo) precisa
  ser "dirigente de campo" (`pessoa_apta` regra `dirigente_campo`): irmão batizado,
  ligado na ficha (padrão: todos, menos idoso/limitado, repreendido e não habilitado).
- **Território de cada saída** (migração 033): em Campo, cada saída mostra o
  território/quadra designado e, para quem designa, os botões de designar.
  Detalhes em [territorios.md](territorios.md).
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

