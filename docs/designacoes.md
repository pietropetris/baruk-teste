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
- **Saídas avulsas e anulação por evento** (migração 054): além das saídas fixas, "Gerenciar saídas" cria saídas **avulsas**
  (uma data, com ocasião opcional: campanha, evento, feriado…, e a marca de programação da visita do superintendente); `saidas_campo.data` (o dia da semana vem da data; não
  alterna). Uma avulsa só existe na semana da data. A regra de quais saídas valem numa semana é única: `saidaValeNaSemana`
  (`lib/designacoes/campo.ts`) e `saida_vale_na_semana` (banco, usada por `sou_dirigente`, `designar_territorios_semana` e
  `saida_em_curso`):
  - **visita do superintendente**: as saídas normais da semana ficam anuladas; vale a programação específica (as avulsas);
  - **congresso**: todas as saídas de sexta, sábado e domingo da semana ficam anuladas;
  - **assembleia**: ficam anuladas as saídas do dia da assembleia (`semanas_reuniao.assembleia_data`, escolhido em "Esta semana",
    `definir_assembleia_data`).
  Em Campo, as anuladas aparecem riscadas com o motivo; o sorteio, o aviso de designações, o Testemunho público (saída da semana)
  e o território da saída ignoram as anuladas.
- **Programação de campo**: as saídas (fixas e avulsas) e o testemunho público se criam em **Editar programação** (Serviço de Campo → `/campo/programacao`);
  em Designações → Campo, "Editar programação de campo" leva para lá.
- **Reunião** (`/designacoes`): uma só página com as abas Meio de semana e Fim de semana. A leitura é em cartões (`reuniao-visual.tsx`): Presidente e Oração final
  numa linha só (papel e nome), seções coloridas com o total de minutos (Tesouros, Ministério, Vida cristã; tocar na barra recolhe) e, para quem edita, o "+" âmbar
  (falta designar) ou a seta abrem a edição; "Sugerir quem falta" leva ao Sorteio.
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
- **Ordem das páginas** (meio, fim de semana, campo, limpeza): título e seletor de semana, depois a programação da semana (com o aviso do evento), em seguida Indicadores e som (nas reuniões) e só no fim as opções de edição (Esta semana/evento e horários, grupo da semana na limpeza, grupos, gerenciar saídas), porque quem edita também usa a tela só para consultar. O aviso do evento (`EventoSemana parte="aviso"`) fica no topo; os controles (`parte="edicao"`, "Esta semana") só aparecem com a edição da reunião ativa (estado compartilhado em `edicao-semana.tsx`; sem reunião na semana, ficam sempre visíveis). "Montar designações" fica no card só enquanto a semana não tem designações; com elas, "Editar designações" vai para a base da página, como primeiro botão (`RodapeAcoes`), seguido de "Montar/editar múltiplas semanas" e "Exportar". Na lista de várias semanas o botão continua no card de cada semana.
- **Exportação em PDF e JPEG** (botão "Exportar" ao lado do seletor de semana;
  feita no navegador, nada sai do aparelho; sem migração): o desenho é um canvas
  A4 em pé (`lib/designacoes/exportacao/`), e o PDF e o JPEG saem da mesma
  imagem (300 dpi; no PDF o texto é imagem). `modelo.ts` guarda medidas e cores
  (ponto de partida da personalização futura), `desenho.ts` as peças comuns
  (cabeçalho com a pena do Baruk, rodapé, ícones lucide discretos, texto com
  reticências), `meio-semana.ts` o desenho de uma reunião e `arquivos.ts` a
  montagem (JPEG; vários viram .zip; PDF por pdf-lib). **Feito: meio de semana**,
  duas reuniões por folha, com indicadores, som e microfone, rótulo de visita e de
  Semana Especial (com horário) e aviso de assembleia/congresso; a dialog marca
  as semanas, mostra a prévia e baixa. Os dados vêm de `dadosExportacaoMeio`
  (só leitura do que todos já veem). Só entra o que está cadastrado (nada de
  texto de publicações). Falta replicar para fim de semana (até 5 por folha),
  campo (um mês por folha, em tabela, sem territórios), limpeza (mais de um mês
  por folha) e indicadores e som.
- **Seletor de semana** (migração 035 e ajustes): "Semana de 3 – 9 de nov. de 2026",
  calendário (toque num dia abre a semana dele) e, para quem edita a área,
  **Montar/editar múltiplas semanas** (`?semanas=4`): a semana e as 3 seguintes
  em lista, "Exibir mais semanas" soma mais 4 (até 52). Na lista de limpeza, uma
  linha por semana com o grupo (exceção ou rodízio); nas saídas de campo,
  "Gerenciar saídas" só aparece na visão de uma semana.
- **Reunião especial**: não cancela as reuniões. A semana segue normal, com o
  rótulo **Semana Especial** visível a todos e, opcionalmente, o horário
  personalizado de cada reunião (`semanas_reuniao.horario_meio`/`horario_fim`,
  `definir_horario_semana`; só nessa semana). Assembleia e congresso continuam
  cancelando as reuniões.
- **Sorteio** (aba visível: `MOSTRAR_SORTEIO = true` em `designacoes/abas.tsx`; com
  `false` ela some, mas a URL /designacoes/sorteio continua abrindo; só
  para quem edita; `lib/designacoes/sorteio.ts`,
  função pura): semanas escolhidas (até 12) e áreas (meio de semana, fim de
  semana — presidente e leitor; o discurso público fica manual —,
  indicadores e som, campo; a limpeza já roda pelo rodízio). Pontos: semanas
  desde a última vez na categoria − partes nas últimas 8 semanas; limitado
  −15 e no máximo uma a cada 4 semanas; ancião/servo com parte em 6 das
  últimas 8 semanas −12 nas partes de estudante; par repetido nas últimas
  26 semanas −10 por vez; pequeno fator aleatório. Mais restritas primeiro;
  quem já tem parte na reunião só entra se não houver outro. Prévia na tela,
  grava com as funções de sempre (regras no banco). Semana não montada usa
  a estrutura padrão (`lib/designacoes/modelos.ts`).
  **Tela** (`_componentes/sorteio*.tsx`): cards de semana a partir da atual (12, em 3 linhas de 4, mês por extenso e fundo alternando claro/escuro por mês, dividido ao meio na semana que vira o mês; "Carregar mais
  semanas" e "Limpar seleção"; toque alterna, Shift+clique escolhe o intervalo, mouse arrasta, celular e tablet seguram
  um instante e arrastam; qualquer conjunto de segundas, não só seguidas); cards de área e opções
  (manter, incluir irmãs); **Falar o que sortear** (no topo direito da página; `lib/voz/sorteio.ts`, leitura por palavras, sem IA, sobre
  `useCapturaVoz`: troca de motor pelo `lib/voz/motores.ts` sem mudar a tela). **Sortear** só mostra a
  prévia compacta (`carregarSorteio`, nada é gravado); **Editar** troca pessoas na prévia; **Aprovar**
  pergunta "Você conferiu?": **Sim, conferi** grava semana por semana; **Não, preciso editar** só abre a
  edição. As duas respostas vão para o log `aprovacoes_sorteio` (migração 047, `registrar_aprovacao_sorteio`:
  quem, semanas, áreas, opções, conferiu, editou, resultado; sem nomes das designações), listado em
  "Aprovações recentes" no fim da página (`sorteio-historico.tsx`).

