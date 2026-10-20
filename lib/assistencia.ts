import { anoDeServico } from "@/lib/mes";

// Assistência às reuniões (S-88): por mês, reunião e semana (1 a 5). Cada
// semana tem a assistência ou uma nota de que não houve reunião.
//
// Médias: total de assistência ÷ número de reuniões realizadas (semanas com
// número). A média anual soma todas as reuniões do ano de serviço; não é a
// média das médias mensais.

export type Reuniao = "meio_semana" | "fim_semana";

export const REUNIOES: { valor: Reuniao; rotulo: string }[] = [
  { valor: "meio_semana", rotulo: "Meio de semana" },
  { valor: "fim_semana", rotulo: "Fim de semana" },
];

export const SEMANAS = [1, 2, 3, 4, 5] as const;

export type Assistencia = {
  /** "YYYY-MM" */
  mes: string;
  reuniao: Reuniao;
  semana: number;
  assistencia: number | null;
  /** Motivo de não ter havido reunião (exclusivo com `assistencia`). */
  nota: string | null;
};

export type Resumo = {
  /** Reuniões realizadas (semanas com número). */
  reunioes: number;
  total: number;
  /** Arredondada para inteiro; null sem reuniões. */
  media: number | null;
};

export function resumir(lista: Assistencia[]): Resumo {
  const realizadas = lista.filter((a) => a.assistencia !== null);
  const total = realizadas.reduce((s, a) => s + (a.assistencia ?? 0), 0);
  return {
    reunioes: realizadas.length,
    total,
    media: realizadas.length > 0 ? Math.round(total / realizadas.length) : null,
  };
}

export function resumoDoMes(lista: Assistencia[], mes: string, reuniao: Reuniao): Resumo {
  return resumir(lista.filter((a) => a.mes === mes && a.reuniao === reuniao));
}

export function resumoDoAno(lista: Assistencia[], ano: number, reuniao: Reuniao): Resumo {
  return resumir(lista.filter((a) => a.reuniao === reuniao && anoDeServico(a.mes) === ano));
}

/**
 * Semana do S-88 de uma reunião: a 1.ª semana é a primeira vez que aquele
 * dia da semana aparece no mês ("2026-10-18", domingo → semana 3).
 */
export function semanaDaData(data: string): { mes: string; semana: number } {
  return { mes: data.slice(0, 7), semana: Math.ceil(Number(data.slice(8, 10)) / 7) };
}

/** Reunião pelo dia da semana: sábado e domingo = fim de semana. */
export function reuniaoDoDia(data: string): Reuniao {
  const [a, m, d] = data.split("-").map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return dia === 0 || dia === 6 ? "fim_semana" : "meio_semana";
}
