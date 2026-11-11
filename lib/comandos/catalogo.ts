import { z } from "zod";

// Catálogo do assistente de voz: o que cada comando faz, quem pode usar e os
// dados que a IA tira da fala. A IA só recebe os comandos (e destinos) do
// papel logado; nomes de pessoas e datas são resolvidos no código
// (lib/comandos/resolver.ts), não pela IA. Tudo que grava ou baixa pede
// confirmação; só navegar é direto.

/**
 * Papéis do assistente. Toda pessoa com cadastro é "publicador"; os demais
 * vêm das funções e dos grupos (lib/permissoes.ts).
 */
export type Papel = "publicador" | "superintendente" | "comissao" | "secretario";

export type ContextoComandos = {
  papeis: ReadonlySet<Papel>;
  /** Notificações configuradas na instalação (o destino só aparece com elas). */
  notificacoes: boolean;
};

const pode = (ctx: ContextoComandos, papeis: readonly Papel[]) => papeis.some((p) => ctx.papeis.has(p));

// ---------------------------------------------------------------------------
// Destinos de "ir para"

export type Destino = {
  id: string;
  rotulo: string;
  /** Para a IA reconhecer o pedido. */
  descricao: string;
  papeis: Papel[];
  href: (ctx: ContextoComandos) => string;
  requerNotificacoes?: boolean;
};

const fixo = (href: string) => () => href;

export const DESTINOS: Destino[] = [
  {
    id: "registrar_horas",
    rotulo: "Registrar horas",
    descricao: "diário de horas do dia a dia (lançar, ver as horas do mês)",
    papeis: ["publicador"],
    href: fixo("/horas"),
  },
  {
    id: "meu_relatorio",
    rotulo: "Meu relatório",
    descricao: "relatório mensal da própria pessoa (enviar ou ver o relatório)",
    papeis: ["publicador"],
    href: fixo("/publicador"),
  },
  {
    id: "registros",
    rotulo: "Registros",
    descricao: "Registros de Publicador (S-21): o próprio registro ou, para quem pode, os de todos",
    papeis: ["publicador"],
    href: (ctx) => (ctx.papeis.has("secretario") ? "/secretario/registros" : "/registros"),
  },
  {
    id: "meu_grupo",
    rotulo: "Meu Grupo",
    descricao: "relatórios do grupo de campo que a pessoa supervisiona",
    papeis: ["superintendente"],
    href: fixo("/grupo"),
  },
  {
    id: "notificacoes",
    rotulo: "Lembretes",
    descricao: "lembretes do relatório, das funções e de eventos (ligar, desligar, horário)",
    papeis: ["publicador"],
    href: fixo("/lembretes"),
    requerNotificacoes: true,
  },
  {
    id: "visao_congregacional",
    rotulo: "Visão Congregacional",
    descricao: "relatórios do mês de toda a congregação, quem enviou e quem falta, totais",
    papeis: ["secretario"],
    href: fixo("/secretario"),
  },
  {
    id: "reunioes",
    rotulo: "Reuniões",
    descricao: "assistência às reuniões, médias, S-88",
    papeis: ["secretario"],
    href: fixo("/secretario/reunioes"),
  },
  {
    id: "pessoas",
    rotulo: "Pessoas da Congregação",
    descricao: "lista de pessoas e cadastros",
    papeis: ["secretario"],
    href: fixo("/secretario/pessoas"),
  },
  {
    id: "novo_cadastro",
    rotulo: "Novo cadastro",
    descricao: "cadastrar uma pessoa nova",
    papeis: ["secretario"],
    href: fixo("/secretario/pessoas/novo"),
  },
  {
    id: "grupos",
    rotulo: "Grupos de Campo",
    descricao: "grupos de campo e superintendentes",
    papeis: ["secretario"],
    href: fixo("/secretario/grupos"),
  },
  {
    id: "contatos",
    rotulo: "Lista de contatos",
    descricao: "telefones, endereços e contatos de emergência",
    papeis: ["secretario"],
    href: fixo("/secretario/pessoas/contatos"),
  },
  {
    id: "importar_registros",
    rotulo: "Importar registros",
    descricao: "importar registros de um arquivo JSON ou CSV",
    papeis: ["secretario"],
    href: fixo("/secretario/registros/importar"),
  },
];

export function destinosPermitidos(ctx: ContextoComandos): Destino[] {
  return DESTINOS.filter((d) => pode(ctx, d.papeis) && (!d.requerNotificacoes || ctx.notificacoes));
}

// ---------------------------------------------------------------------------
// Campos que a IA preenche (iguais entre comandos que os usam)

const campo = {
  data: z
    .string()
    .nullable()
    .describe('Data no formato AAAA-MM-DD, calculada a partir de hoje ("ontem", "domingo passado", "dia 12"). null se não falou.'),
  horas: z
    .number()
    .nullable()
    .describe('Duração em horas, com fração: "uma hora e meia" = 1.5, "45 minutos" = 0.75. null se não falou.'),
  ldc: z.boolean().nullable().describe("true se disse que são horas de LDC, construção ou manutenção de Salão."),
  nota: z.string().nullable().describe("Nota curta sobre o lançamento, se a pessoa disse (ex.: \"revisitas\"). null se não."),
  mes: z
    .enum(["anterior", "atual", "outro", "nao_mencionado"])
    .nullable()
    .describe('Mês do relatório pelo nome ou "mês passado": anterior, atual, outro (nenhum dos dois) ou nao_mencionado.'),
  reuniao: z
    .enum(["meio_semana", "fim_semana", "nao_mencionado"])
    .nullable()
    .describe("Reunião do meio de semana ou do fim de semana, se disse."),
  assistencia: z.number().int().nullable().describe("Número de assistentes da reunião."),
  pessoa: z
    .string()
    .nullable()
    .describe("Nome da pessoa exatamente como foi falado (sem corrigir nem completar). null se não citou ninguém."),
  todas: z.boolean().nullable().describe("true se pediu de todos / da congregação inteira."),
  ano_servico: z
    .number()
    .int()
    .nullable()
    .describe("Ano de INÍCIO do ano de serviço (setembro a agosto), se a pessoa indicou um. null = não falou."),
  parte: z
    .enum(["cadastro", "registro", "nao_mencionado"])
    .nullable()
    .describe('"registro" se pediu o registro/S-21/relatórios da pessoa; "cadastro" se pediu a ficha/cadastro/dados.'),
};

export type Campos = { [K in keyof typeof campo]: z.infer<(typeof campo)[K]> };

// ---------------------------------------------------------------------------
// Comandos

export type IdComando =
  | "ir_para"
  | "registrar_horas"
  | "fazer_relatorio"
  | "lancar_assistencia"
  | "exportar_s21"
  | "exportar_s88"
  | "abrir_pessoa";

export type Comando = {
  id: IdComando;
  /** Para a IA: o que o comando faz e quando usar. */
  descricao: string;
  papeis: Papel[];
  /** Como executa (a confirmação vale para "local" e "baixar"). */
  execucao: "navegar" | "abrir_preenchido" | "baixar" | "local";
  /** Campos que a IA preenche para este comando. */
  campos: (keyof Campos)[];
};

export const COMANDOS: Comando[] = [
  {
    id: "ir_para",
    descricao: 'Abrir uma tela do app ("abre as reuniões", "quero ver meu registro"). Campo "destino".',
    papeis: ["publicador"],
    execucao: "navegar",
    campos: [],
  },
  {
    id: "registrar_horas",
    descricao:
      'Lançar horas no diário de Registrar horas ("registra duas horas hoje", "fiz uma hora e meia ontem de revisitas", "três horas de LDC"). Campos data, horas, ldc, nota.',
    papeis: ["publicador"],
    execucao: "local",
    campos: ["data", "horas", "ldc", "nota"],
  },
  {
    id: "fazer_relatorio",
    descricao:
      'Fazer/enviar o relatório mensal de serviço ("quero fazer meu relatório", "meu relatório de setembro: participei e dirigi dois estudos"). Abre Meu relatório preenchido com o que foi falado. Campo mes.',
    papeis: ["publicador"],
    execucao: "abrir_preenchido",
    campos: ["mes"],
  },
  {
    id: "lancar_assistencia",
    descricao:
      'Lançar a assistência de uma reunião ("a reunião de ontem teve 85", "assistência de domingo: 92"). Abre Reuniões com a semana preenchida. Campos data, reuniao, assistencia.',
    papeis: ["secretario"],
    execucao: "abrir_preenchido",
    campos: ["data", "reuniao", "assistencia"],
  },
  {
    id: "exportar_s21",
    descricao:
      'Exportar/baixar o S-21 (Registro de Publicador) em PDF de uma pessoa ou de todos ("exporta o S-21 do João Silva", "baixa os registros de todos do ano passado"). Campos pessoa, todas, ano_servico.',
    papeis: ["secretario"],
    execucao: "baixar",
    campos: ["pessoa", "todas", "ano_servico"],
  },
  {
    id: "exportar_s88",
    descricao: 'Exportar/baixar o S-88 (assistência às reuniões) em PDF ("exporta o S-88"). Campo ano_servico.',
    papeis: ["secretario"],
    execucao: "baixar",
    campos: ["ano_servico"],
  },
  {
    id: "abrir_pessoa",
    descricao:
      'Abrir a ficha (cadastro) ou o registro de uma pessoa ("abre a ficha da Maria", "registro do irmão Pedro"). Campos pessoa, parte.',
    papeis: ["secretario", "comissao", "superintendente"],
    execucao: "navegar",
    campos: ["pessoa", "parte"],
  },
];

export function comandosPermitidos(ctx: ContextoComandos): Comando[] {
  return COMANDOS.filter((c) => pode(ctx, c.papeis));
}

// ---------------------------------------------------------------------------
// Esquema da resposta da IA (só com os comandos e destinos permitidos)

/**
 * Resposta da IA: o comando, ou "nenhum" com uma pergunta curta. Os campos
 * são planos e anuláveis (o mesmo esquema serve a todos os provedores).
 */
export function esquemaInterpretacao(comandos: Comando[], destinos: Destino[]) {
  const ids = comandos.map((c) => c.id);
  const usados = [...new Set(comandos.flatMap((c) => c.campos))];
  const campos = Object.fromEntries(usados.map((k) => [k, campo[k]])) as Partial<typeof campo>;
  return z.object({
    comando: z.enum(["nenhum", ...ids]),
    destino: (destinos.length
      ? z.enum(destinos.map((d) => d.id) as [string, ...string[]])
      : z.string()
    )
      .nullable()
      .describe('Só para "ir_para": a tela pedida.'),
    ...campos,
    pergunta: z
      .string()
      .nullable()
      .describe('Só com comando "nenhum": pergunta curta para a pessoa completar o pedido, ou explicação de que não é possível.'),
  });
}

export type Interpretacao = { comando: IdComando | "nenhum"; destino: string | null; pergunta: string | null } & Partial<Campos>;
