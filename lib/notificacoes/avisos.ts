// Avisos que a pessoa pode escolher receber, com dia e horário (hora cheia,
// horário de Brasília). Comum à tela (/notificacoes), às Server Actions e ao
// envio (lembretes.ts). Colunas em notificacoes_preferencias (migração 018).

export type ChaveAviso = "dia1" | "dia5" | "resumo";

export type DefinicaoAviso = {
  chave: ChaveAviso;
  /** Dia do mês em que o aviso sai. */
  dia: number;
  rotulo: string;
  descricao: string;
  /** Só para o secretário. */
  secretario: boolean;
  colunaAtivo: "lembrete_dia1" | "lembrete_dia5" | "resumo_secretario";
  colunaHora: "hora_dia1" | "hora_dia5" | "hora_resumo";
};

export const AVISOS: DefinicaoAviso[] = [
  {
    chave: "dia1",
    dia: 1,
    rotulo: "Lembrete do relatório",
    descricao: "Dia 1, se o relatório do mês que fechou ainda não foi enviado.",
    secretario: false,
    colunaAtivo: "lembrete_dia1",
    colunaHora: "hora_dia1",
  },
  {
    chave: "dia5",
    dia: 5,
    rotulo: "Último aviso",
    descricao: "Dia 5, se o relatório ainda estiver pendente.",
    secretario: false,
    colunaAtivo: "lembrete_dia5",
    colunaHora: "hora_dia5",
  },
  {
    chave: "resumo",
    dia: 5,
    rotulo: "Resumo de pendências",
    descricao: "Dia 5: quantos ainda não enviaram o relatório.",
    secretario: true,
    colunaAtivo: "resumo_secretario",
    colunaHora: "hora_resumo",
  },
];

export const HORA_MINIMA = 7;
export const HORA_MAXIMA = 22;
export const HORA_PADRAO = 18;
export const HORAS = Array.from({ length: HORA_MAXIMA - HORA_MINIMA + 1 }, (_, i) => HORA_MINIMA + i);

export type EscolhaAviso = { ativo: boolean; hora: number };
export type EscolhasAvisos = Record<ChaveAviso, EscolhaAviso>;

/** Linha de notificacoes_preferencias (ou null: sem escolhas ainda). */
export type LinhaPreferencias = {
  email: boolean;
  lembrete_dia1: boolean;
  lembrete_dia5: boolean;
  resumo_secretario: boolean;
  hora_dia1: number;
  hora_dia5: number;
  hora_resumo: number;
};

export const COLUNAS_PREFERENCIAS =
  "email, lembrete_dia1, lembrete_dia5, resumo_secretario, hora_dia1, hora_dia5, hora_resumo";

/** Escolhas da pessoa; sem linha, tudo ligado às 18h. */
export function escolhasDe(linha: LinhaPreferencias | null): EscolhasAvisos {
  return Object.fromEntries(
    AVISOS.map((a) => [
      a.chave,
      { ativo: linha ? linha[a.colunaAtivo] : true, hora: linha ? linha[a.colunaHora] : HORA_PADRAO },
    ]),
  ) as EscolhasAvisos;
}

export const horaValida = (h: unknown): h is number =>
  typeof h === "number" && Number.isInteger(h) && h >= HORA_MINIMA && h <= HORA_MAXIMA;
