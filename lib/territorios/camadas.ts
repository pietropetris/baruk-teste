import type { Map as MapaMapLibre } from "maplibre-gl";

// Camadas do mapa-base com construções e lugares (prédios públicos, escolas,
// hospitais, números de casa e ícones). Identificadas pela camada de dados do
// estilo (`source-layer`), não pelo id, porque o estilo é configurável
// (MAPA_ESTILO_URL). As camadas do Baruk não têm `source-layer`.

const CAMADAS_DE_CONSTRUCOES = new Set(["building", "housenumber", "poi"]);

/** Mostra ou esconde as construções e lugares que já vêm no mapa-base. */
export function mostrarConstrucoesDoMapa(mapa: MapaMapLibre, visivel: boolean) {
  for (const camada of mapa.getStyle().layers) {
    const origem = (camada as { "source-layer"?: string })["source-layer"];
    if (origem && CAMADAS_DE_CONSTRUCOES.has(origem)) {
      mapa.setLayoutProperty(camada.id, "visibility", visivel ? "visible" : "none");
    }
  }
}
