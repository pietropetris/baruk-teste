# Voz: relatório falado e assistente

Detalhes do módulo; regras gerais no [CLAUDE.md](../CLAUDE.md).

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

## Motores de transcrição e "Falar registro de horas"

- **Motores** (`lib/voz/`): `tipos.ts` define `MotorVoz` (`iniciar(opcoes, retornos)` → `{ parar, cancelar }`,
  com `onTexto` parcial e `onFim` final). Hoje só o do navegador (`motor-navegador.ts`, Web Speech; religa nas
  pausas e junta os trechos). `motores.ts` escolhe o motor por `NEXT_PUBLIC_VOZ_MOTOR` (`navegador` padrão;
  `ia` e `whisper` são ganchos ainda indisponíveis, com a descrição de como implementar: IA grava o áudio e
  transcreve pela camada `lib/ia/`; Whisper roda um modelo instalado) e volta ao do navegador se o escolhido
  não estiver disponível. O hook `useCapturaVoz` (`_visao/captura-voz.tsx`) usa o motor, então Meu relatório,
  o assistente e Registrar horas trocam de motor sem mudanças.
- **Falar o que sortear** (Designações → Sorteio): `interpretarSorteio` (`lib/voz/sorteio.ts`, função pura, sem IA)
  entende áreas (meio de semana, fim de semana, indicadores e som, campo), "próximas N semanas", manter/refazer e
  irmãs. Usa `useCapturaVoz`, então herda o motor configurado (navegador, IA ou Whisper).
- **Falar registro de horas** (Registrar horas, antes do botão Registrar; some sem reconhecimento de fala):
  ouve até 4 s de silêncio ou 30 s, interpreta **só por regras** (`lib/voz/horas.ts`, sem IA: tempo — "duas horas
  e meia", "1h30", "45 minutos" —, dia — hoje, ontem, anteontem, "dia 12", dd/mm, dia da semana —, LDC/abono/
  construção e "nota …") e preenche o formulário; nada é gravado até a pessoa tocar em Registrar.
