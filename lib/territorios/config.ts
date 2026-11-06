import "server-only";

/** Configuração do mapa (variáveis de ambiente; ver .env.example). */
export type ConfigMapa = {
  /** URL do style.json do MapLibre. */
  estilo: string;
  /** Tiles raster de satélite ({z}/{x}/{y}), opcional. */
  satelite: { url: string; atribuicao: string } | null;
};

const ESTILO_PADRAO = "https://tiles.openfreemap.org/styles/liberty";

export function configMapa(): ConfigMapa {
  const estilo = process.env.MAPA_ESTILO_URL?.trim() || ESTILO_PADRAO;
  const url = process.env.MAPA_SATELITE_URL?.trim();
  return {
    estilo,
    satelite: url ? { url, atribuicao: process.env.MAPA_SATELITE_ATRIBUICAO?.trim() ?? "" } : null,
  };
}
