import { semanasEntre } from "./semana";

// Saídas de campo (migração 025): dia e horário fixos; o local é urbano,
// rural ou alternado (um numa semana, o outro na seguinte, a partir de uma
// semana de referência).

export type Local = "urbano" | "rural";

export type Saida = {
  id: number;
  dia_semana: number;
  horario: string;
  /** Duração da saída em minutos (migração 050). */
  duracao_minutos: number;
  local: Local | "alternado";
  alternancia_inicio: string | null;
  alternancia_local: Local | null;
  dirigente_fixo_id: string | null;
  /** Grupo de campo da saída; nulo = a congregação toda (migração 051). */
  grupo_id?: number | null;
  /** Saídas com o mesmo encontro_id são o mesmo encontro, uma linha por grupo. */
  encontro_id?: string | null;
  /** Dirigente fixo da saída (do encontro), que vale como o de cada grupo se não houver outro. */
  encontro_dirigente_fixo_id?: string | null;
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
  [...lista].sort(
    (a, b) =>
      a.dia_semana - b.dia_semana ||
      a.horario.localeCompare(b.horario) ||
      (a.encontro_id ?? "").localeCompare(b.encontro_id ?? "") ||
      (a.grupo_id ?? 0) - (b.grupo_id ?? 0),
  );

/** Um encontro de campo: uma saída (sem grupo) ou as linhas dos grupos que saem juntos no mesmo horário. */
export type EncontroCampo = {
  chave: string;
  encontroId: string | null;
  saidas: Saida[];
};

/** Agrupa as linhas de um mesmo encontro (ordem das saídas mantida). */
export function agruparEncontros(lista: Saida[]): EncontroCampo[] {
  const encontros: EncontroCampo[] = [];
  const porId = new Map<string, EncontroCampo>();
  for (const s of lista) {
    if (s.encontro_id) {
      const existente = porId.get(s.encontro_id);
      if (existente) {
        existente.saidas.push(s);
        continue;
      }
      const novo = { chave: s.encontro_id, encontroId: s.encontro_id, saidas: [s] };
      porId.set(s.encontro_id, novo);
      encontros.push(novo);
    } else {
      encontros.push({ chave: String(s.id), encontroId: null, saidas: [s] });
    }
  }
  return encontros;
}

/** Dirigente da saída na semana, como o banco calcula (dirigente_efetivo). */
export function dirigenteEfetivo(
  s: Saida,
  semanais: Record<number, string | null>,
  doEncontro: Record<string, string | null>,
): string | null {
  return (
    s.dirigente_fixo_id ??
    semanais[s.id] ??
    (s.encontro_id ? (doEncontro[s.encontro_id] ?? null) : null) ??
    s.encontro_dirigente_fixo_id ??
    null
  );
}
