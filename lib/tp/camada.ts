import type { GeoJSONSource, Map as MapaMapLibre } from "maplibre-gl";
import type { FeatureCollection } from "geojson";
import { ROTULO_FERRAMENTA, type PontoTP, type TipoFerramenta } from "./tipos";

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
  // Tocar no ponto mostra que tipos de trabalho podem ser feitos nele.
  m.on("click", "pontos-tp-circulo", async (e) => {
    const f = e.features?.[0];
    if (!f) return;
    const maplibregl = await import("maplibre-gl");
    const propriedades = f.properties as { nome?: string; tipos?: string; observacoes?: string };
    new maplibregl.Popup({ closeButton: true, maxWidth: "260px" })
      .setLngLat(e.lngLat)
      .setDOMContent(conteudoDoPonto(propriedades.nome ?? "", (propriedades.tipos ?? "").split(",").filter(Boolean) as TipoFerramenta[], propriedades.observacoes))
      .addTo(m);
  });
  m.on("mouseenter", "pontos-tp-circulo", () => (m.getCanvas().style.cursor = "pointer"));
  m.on("mouseleave", "pontos-tp-circulo", () => (m.getCanvas().style.cursor = ""));
}

/** Texto do balão do ponto (montado por nós, sem HTML, para o nome não virar código). */
export function conteudoDoPonto(nome: string, tipos: TipoFerramenta[], observacoes?: string | null): HTMLElement {
  const raiz = document.createElement("div");
  raiz.style.cssText = "font: 13px/1.35 system-ui, sans-serif; color: #1f2937";
  const titulo = document.createElement("strong");
  titulo.textContent = nome;
  raiz.appendChild(titulo);
  const linha = document.createElement("div");
  linha.textContent = tipos.length ? `Pode: ${tipos.map((t) => ROTULO_FERRAMENTA[t]?.singular ?? t).join(", ")}` : "Sem tipo de trabalho definido";
  raiz.appendChild(linha);
  if (observacoes) {
    const obs = document.createElement("div");
    obs.style.color = "#6b7280";
    obs.textContent = observacoes;
    raiz.appendChild(obs);
  }
  return raiz;
}

export function preencherPontosTP(m: MapaMapLibre, pontos: PontoTP[]) {
  const fonte = m.getSource(FONTE) as GeoJSONSource | undefined;
  fonte?.setData({
    type: "FeatureCollection",
    features: pontos.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { nome: p.nome, tipos: p.ferramentas.join(","), observacoes: p.observacoes ?? "" } })),
  });
}

/** Mostra ou esconde os pontos (úteis quando ficam perto de alguma casa). */
export function mostrarPontosTP(m: MapaMapLibre, visivel: boolean) {
  for (const id of CAMADAS) if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", visivel ? "visible" : "none");
}
