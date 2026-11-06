# Assistência às reuniões

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md).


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

