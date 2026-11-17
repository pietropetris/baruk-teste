import type { GeoJSONSource, Map as MapaMapLibre } from "maplibre-gl";
import type { FeatureCollection } from "geojson";
import type { PontoTP } from "./tipos";

/** Azul dos pontos de testemunho público (migração 053). */
export const COR_PONTO_TP = "#2563EB";

const FONTE = "pontos-tp";
const CAMADAS = ["pontos-tp-circulo"];

/** Cria a camada de pontos azuis (chame depois do "load" e antes de preencher). */
export function criarCamadaPontosTP(m: MapaMapLibre) {
  if (m.getSource(FONTE)) return;
  m.addSource(FONTE, { type: "geojson", data: { type: "FeatureCollection", features: [] } as FeatureCollection });
  m.addLayer({
    id: "pontos-tp-circulo",
    type: "circle",
    source: FONTE,
    paint: {
      "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 5, 18, 10],
      "circle-color": COR_PONTO_TP,
      "circle-stroke-color": "#FFFFFF",
      "circle-stroke-width": 2,
    },
  });
}

export function preencherPontosTP(m: MapaMapLibre, pontos: PontoTP[]) {
  const fonte = m.getSource(FONTE) as GeoJSONSource | undefined;
  fonte?.setData({
    type: "FeatureCollection",
    features: pontos.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { nome: p.nome } })),
  });
}

/** Mostra ou esconde os pontos (úteis quando ficam perto de alguma casa). */
export function mostrarPontosTP(m: MapaMapLibre, visivel: boolean) {
  for (const id of CAMADAS) if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", visivel ? "visible" : "none");
}
