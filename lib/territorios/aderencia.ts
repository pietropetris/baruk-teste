import type { Map as MapaMapLibre } from "maplibre-gl";
import type { Position } from "geojson";

// Aderência do cursor ao desenhar quadras: o ponto gruda (1) nos cantos das
// quadras já desenhadas e (2) na borda externa das ruas do mapa-base. As ruas
// vêm como linha central (camada `transportation` do estilo, que é
// configurável); a borda é a linha central deslocada, em metros, pela meia
// largura da via, para o lado do cursor. Em metros, e não em pixels, para o
// desenho não mudar com o zoom. Shift desliga o auxílio.

/**
 * Meia largura da pista desenhada (m) por classe de via, sem calçada: é a borda
 * visível da rua no mapa-base. Valores maiores afastam o ponto da rua; menores
 * aproximam. Ajuste aqui se a borda não bater com o estilo configurado.
 */
const MEIA_LARGURA_M: Record<string, number> = {
  motorway: 6,
  trunk: 4.5,
  primary: 4,
  secondary: 3.5,
  tertiary: 3,
  minor: 2.5,
  residential: 2.5,
  street: 2.5,
  service: 1.5,
};

/** Alcance da aderência, em pixels, para as ruas e para os cantos já desenhados. */
const RAIO_RUA_PX = 18;
const RAIO_CANTO_PX = 12;

type Evento = { lng: number; lat: number; containerX: number; containerY: number; heldKeys: string[] };

const M_POR_GRAU_LAT = 110_540;
const mPorGrauLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

export function criarAderencia(
  mapa: MapaMapLibre,
  opcoes: {
    /** Só adere enquanto isso for verdadeiro (ex.: desenhando uma quadra). */
    ativo: () => boolean;
    /** Cantos de quadras já desenhadas (e do território) para encaixar. */
    cantos: () => Position[];
  },
) {
  return (evento: Evento): Position | undefined => {
    if (!opcoes.ativo() || evento.heldKeys.some((k) => k.startsWith("Shift"))) return undefined;
    const cursor = { x: evento.containerX, y: evento.containerY };
    const pixelDe = (p: Position) => {
      const { x, y } = mapa.project([p[0], p[1]]);
      return Math.hypot(x - cursor.x, y - cursor.y);
    };

    // 1) Cantos já desenhados: encaixe exato, sem folga entre quadras vizinhas.
    let melhorCanto: Position | undefined;
    let menorCanto = RAIO_CANTO_PX;
    for (const c of opcoes.cantos()) {
      const d = pixelDe(c);
      if (d < menorCanto) {
        menorCanto = d;
        melhorCanto = c;
      }
    }
    if (melhorCanto) return melhorCanto;

    // 2) Borda externa das ruas.
    const camadas = mapa
      .getStyle()
      .layers.filter((l) => l.type === "line" && (l as { "source-layer"?: string })["source-layer"] === "transportation")
      .map((l) => l.id);
    if (camadas.length === 0) return undefined;
    const r = RAIO_RUA_PX;
    const ruas = mapa.queryRenderedFeatures(
      [
        [cursor.x - r, cursor.y - r],
        [cursor.x + r, cursor.y + r],
      ],
      { layers: camadas },
    );

    const kx = mPorGrauLng(evento.lat);
    let melhor: Position | undefined;
    let menor = RAIO_RUA_PX;
    for (const f of ruas) {
      const classe = String(f.properties?.class ?? "");
      const meia = MEIA_LARGURA_M[classe];
      if (!meia || f.properties?.brunnel === "tunnel") continue;
      const g = f.geometry;
      const linhas = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
      for (const linha of linhas) {
        for (let i = 0; i < linha.length - 1; i++) {
          // Segmento em metros, com o cursor na origem.
          const ax = (linha[i][0] - evento.lng) * kx;
          const ay = (linha[i][1] - evento.lat) * M_POR_GRAU_LAT;
          const bx = (linha[i + 1][0] - evento.lng) * kx;
          const by = (linha[i + 1][1] - evento.lat) * M_POR_GRAU_LAT;
          const sx = bx - ax;
          const sy = by - ay;
          const comp2 = sx * sx + sy * sy;
          if (comp2 === 0) continue;
          const t = Math.max(0, Math.min(1, -(ax * sx + ay * sy) / comp2));
          const cx = ax + t * sx; // ponto da linha central mais perto do cursor
          const cy = ay + t * sy;
          let ux = -cx; // da linha central para o cursor
          let uy = -cy;
          let n = Math.hypot(ux, uy);
          if (n < 0.01) {
            // Cursor em cima da linha central: escolhe o lado pela normal do trecho.
            const c = Math.sqrt(comp2);
            ux = -sy / c;
            uy = sx / c;
            n = 1;
          }
          // Ponto da borda: a meia largura da via, do lado do cursor.
          const ex = cx + (ux / n) * meia;
          const ey = cy + (uy / n) * meia;
          const ponto: Position = [evento.lng + ex / kx, evento.lat + ey / M_POR_GRAU_LAT];
          const d = pixelDe(ponto);
          if (d < menor) {
            menor = d;
            melhor = ponto;
          }
        }
      }
    }
    return melhor;
  };
}
