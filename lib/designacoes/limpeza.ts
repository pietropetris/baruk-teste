import { semanasEntre } from "./semana";

// Limpeza do Salão (migração 025): grupos em rodízio semanal. O primeiro
// grupo da ordem limpa na semana de início; a cada semana, o seguinte. Uma
// exceção (limpeza_semanas) troca o grupo de uma semana sem mexer no rodízio.

export type GrupoLimpeza = { id: number; nome: string; ordem: number };

export const ordenarGrupos = (grupos: GrupoLimpeza[]) =>
  [...grupos].sort((a, b) => a.ordem - b.ordem || a.id - b.id);

/** Grupo da semana: a exceção, se houver; senão o do rodízio (null sem grupos ou sem início). */
export function grupoDaSemana(
  grupos: GrupoLimpeza[],
  inicio: string | null,
  excecoes: Map<string, number>,
  semana: string,
): { grupo: GrupoLimpeza | null; excecao: boolean } {
  const excecao = excecoes.get(semana);
  if (excecao !== undefined) {
    return { grupo: grupos.find((g) => g.id === excecao) ?? null, excecao: true };
  }
  const ordem = ordenarGrupos(grupos);
  if (!inicio || ordem.length === 0) return { grupo: null, excecao: false };
  const n = semanasEntre(inicio, semana);
  return { grupo: ordem[((n % ordem.length) + ordem.length) % ordem.length], excecao: false };
}
