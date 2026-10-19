// Preferência de exibição das médias anuais no topo da aba Reuniões, guardada
// num cookie do aparelho (não é dado da congregação; nada vai para o banco).

/** "sempre" (padrão), "setembro" (só no mês de setembro) ou "nunca". */
export type MediasAnuais = "sempre" | "setembro" | "nunca";

export const COOKIE_MEDIAS_ANUAIS = "baruk-medias-anuais";

export function lerMediasAnuais(valor: string | undefined): MediasAnuais {
  return valor === "setembro" || valor === "nunca" ? valor : "sempre";
}
