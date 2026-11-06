import { semanasEntre } from "./semana";

// Saídas de campo (migração 025): dia e horário fixos; o local é urbano,
// rural ou alternado (um numa semana, o outro na seguinte, a partir de uma
// semana de referência).

export type Local = "urbano" | "rural";

export type Saida = {
  id: number;
  dia_semana: number;
  horario: string;
  local: Local | "alternado";
  alternancia_inicio: string | null;
  alternancia_local: Local | null;
  dirigente_fixo_id: string | null;
};

export const ROTULO_LOCAL: Record<Local, string> = { urbano: "Urbano", rural: "Rural" };

/** Local da saída numa semana. */
export function localNaSemana(s: Saida, semana: string): Local {
  if (s.local !== "alternado") return s.local;
  const inicial = s.alternancia_local ?? "urbano";
  const outro: Local = inicial === "urbano" ? "rural" : "urbano";
  const n = semanasEntre(s.alternancia_inicio ?? semana, semana);
  return ((n % 2) + 2) % 2 === 0 ? inicial : outro;
}

/** "08:30:00" → "08:30". */
export const horaCurta = (h: string) => h.slice(0, 5);

export const ordenarSaidas = (lista: Saida[]) =>
  [...lista].sort((a, b) => a.dia_semana - b.dia_semana || a.horario.localeCompare(b.horario));
