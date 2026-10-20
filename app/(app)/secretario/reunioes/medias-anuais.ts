// Preferência de exibição das médias anuais no topo da aba Reuniões, guardada
// num cookie do aparelho (não é dado da congregação; nada vai para o banco).

/** "setembro" (padrão: só no mês de setembro), "sempre" ou "nunca". */
export type MediasAnuais = "sempre" | "setembro" | "nunca";

export const COOKIE_MEDIAS_ANUAIS = "baruk-medias-anuais";

export function lerMediasAnuais(valor: string | undefined): MediasAnuais {
  return valor === "sempre" || valor === "nunca" ? valor : "setembro";
}
