import "server-only";

/** Configuração do mapa (variáveis de ambiente; ver .env.example). */
export type ConfigMapa = {
  /** URL do style.json do MapLibre. */
  estilo: string;
  /** Tiles raster de satélite ({z}/{x}/{y}), opcional. */
  satelite: { url: string; atribuicao: string } | null;
};

const BUSCA_PADRAO = "https://photon.komoot.io";

/**
 * Serviço de busca de lugares (API do Photon, com sugestões enquanto se
 * digita). Sem valor, usa o servidor público do Photon (dados do
 * OpenStreetMap, sem chave).
 */
export function urlBuscaLugares(): string {
  return (process.env.MAPA_BUSCA_URL?.trim() || BUSCA_PADRAO).replace(/\/+$/, "");
}

const ESTILO_PADRAO = "https://tiles.openfreemap.org/styles/liberty";

export function configMapa(): ConfigMapa {
  const estilo = process.env.MAPA_ESTILO_URL?.trim() || ESTILO_PADRAO;
  const url = process.env.MAPA_SATELITE_URL?.trim();
  return {
    estilo,
    satelite: url ? { url, atribuicao: process.env.MAPA_SATELITE_ATRIBUICAO?.trim() ?? "" } : null,
  };
}

/**
 * Fontes das casas para importar (só leitura, sem chave): VIDA no Source
 * Cooperative e a API Overpass do OpenStreetMap.
 */
export function fontesCasas(): { vida: string; overpass: string; busca: string } {
  return {
    vida: (
      process.env.MAPA_VIDA_URL?.trim() || "https://data.source.coop/vida/google-microsoft-osm-open-buildings"
    ).replace(/\/+$/, ""),
    overpass: process.env.MAPA_OVERPASS_URL?.trim() || "https://overpass-api.de/api/interpreter",
    busca: urlBuscaLugares(),
  };
}
