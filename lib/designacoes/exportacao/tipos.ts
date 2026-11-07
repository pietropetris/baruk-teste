import type { Evento, Secao, TipoParte } from "../tipos";

// Dados que as exportações de designações recebem (já com os nomes resolvidos
// no servidor; ver exportacao-actions em app/(app)/designacoes).

export type ParteExportada = {
  secao: Secao;
  tipo: TipoParte;
  ordem: number;
  tema: string | null;
  minutos: number | null;
  /** Nome de quem faz a parte (da congregação ou de fora). */
  designado: string | null;
  /** Ajudante ou leitor. */
  ajudante: string | null;
};

export type SemanaExportada = {
  /** Segunda-feira, "AAAA-MM-DD". */
  semana: string;
  evento: Evento;
  superintendente: string | null;
  /** Horário personalizado das reuniões da semana especial, "19:30". */
  horario: string | null;
  partes: ParteExportada[];
};

export type DadosExportacao = {
  congregacao: string;
  semanas: SemanaExportada[];
};
