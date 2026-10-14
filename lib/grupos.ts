/**
 * Nome do grupo como é exibido. Congregação com um só grupo: o grupo assume
 * o nome da congregação (ex.: "Grupo Rio do Campo").
 */
export function nomeDoGrupo(
  nome: string,
  totalGruposDaCongregacao: number,
  congregacao: string | null | undefined,
): string {
  return totalGruposDaCongregacao === 1 && congregacao ? `Grupo ${congregacao}` : nome;
}
