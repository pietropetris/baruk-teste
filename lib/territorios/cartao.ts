import type { FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import type { StyleSpecification } from "maplibre-gl";

// Cartão do território em PDF (A4 paisagem), feito no navegador: o mapa é
// desenhado fora da tela com o MapLibre, vira imagem e entra no PDF (pdf-lib)
// com título, legenda e a atribuição das fontes. Nada sai do aparelho.
// "Não visitar" aparece como um X neutro: nunca o motivo nem observações.

export type DadosCartao = {
  numero: string;
  nome: string | null;
  tipo: "urbano" | "rural";
  limite: MultiPolygon;
  divisoes: { id: string; nome: string; ordem: number; contorno: MultiPolygon }[];
  casas: {
    contorno: Polygon;
    nao_visitar: boolean;
    tipo: "casa" | "moradia_irmao" | "salao";
    divisao_id: string | null;
  }[];
};

export type OpcoesCartao = {
  estilo: string;
  satelite?: { url: string; atribuicao: string } | null;
  /** Usa a imagem aérea no lugar do mapa de ruas. */
  usarSatelite?: boolean;
  /** Se informado, só esta quadra/parte entra no cartão. */
  divisaoId?: string | null;
  nomeCongregacao?: string | null;
};

const VERDE = "#173D35";
const DOURADO = "#D8C39A";
const VERMELHO = "#DC2626";
const AZUL = "#2563EB";
const VERDE_SALAO = "#16A34A";

const LARGURA_MAPA = 1400;
const ALTURA_MAPA = 900;
const ESCALA = 2;

function caixa(poligonos: Position[][][]): [[number, number], [number, number]] | null {
  let [o, s, l, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of poligonos)
    for (const anel of p)
      for (const [x, y] of anel) {
        o = Math.min(o, x);
        s = Math.min(s, y);
        l = Math.max(l, x);
        n = Math.max(n, y);
      }
  return Number.isFinite(o) ? [[o, s], [l, n]] : null;
}

const centro = (g: Polygon | MultiPolygon): [number, number] => {
  const poligonos = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const c = caixa(poligonos)!;
  return [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
};

function hex(cor: string) {
  const n = parseInt(cor.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const;
}

/** Desenha o mapa fora da tela e devolve a imagem (JPEG) e os pontos projetados. */
async function desenharMapa(d: DadosCartao, o: OpcoesCartao) {
  const maplibregl = await import("maplibre-gl");
  maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.js");

  const recipiente = document.createElement("div");
  recipiente.style.cssText = `position:fixed;left:-10000px;top:0;width:${LARGURA_MAPA}px;height:${ALTURA_MAPA}px`;
  document.body.appendChild(recipiente);

  const foco = o.divisaoId ? d.divisoes.find((v) => v.id === o.divisaoId) : null;
  const casas = d.casas.filter((c) => !foco || c.divisao_id === foco.id);
  const limites = caixa(((foco?.contorno ?? d.limite) as MultiPolygon).coordinates);
  if (!limites) {
    recipiente.remove();
    throw new Error("Território sem limite.");
  }

  const mapa = new maplibregl.Map({
    container: recipiente,
    style: o.estilo as unknown as StyleSpecification | string,
    bounds: limites,
    fitBoundsOptions: { padding: 50, maxZoom: 19 },
    interactive: false,
    attributionControl: false,
    pixelRatio: ESCALA,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  } as ConstructorParameters<typeof maplibregl.Map>[0]);

  try {
    await new Promise<void>((resolver, rejeitar) => {
      mapa.once("load", () => resolver());
      mapa.once("error", (e) => rejeitar(e.error ?? new Error("Erro no mapa.")));
    });

    if (o.usarSatelite && o.satelite) {
      const primeiroRotulo = mapa.getStyle().layers.find((c) => c.type === "symbol")?.id;
      mapa.addSource("satelite", { type: "raster", tiles: [o.satelite.url], tileSize: 256 });
      mapa.addLayer({ id: "satelite", type: "raster", source: "satelite" }, primeiroRotulo);
    }

    const colecao = (features: FeatureCollection["features"]): FeatureCollection => ({ type: "FeatureCollection", features });
    const satelite = Boolean(o.usarSatelite && o.satelite);
    mapa.addSource("limite", {
      type: "geojson",
      data: colecao([{ type: "Feature", geometry: foco?.contorno ?? d.limite, properties: {} }]),
    });
    mapa.addLayer({
      id: "limite",
      type: "line",
      source: "limite",
      paint: { "line-color": satelite ? "#FFFFFF" : VERDE, "line-width": 4 },
    });
    if (!foco && d.divisoes.length > 0) {
      mapa.addSource("divisoes", {
        type: "geojson",
        data: colecao(d.divisoes.map((v) => ({ type: "Feature", geometry: v.contorno, properties: {} }))),
      });
      mapa.addLayer({
        id: "divisoes",
        type: "line",
        source: "divisoes",
        paint: { "line-color": satelite ? DOURADO : VERDE, "line-width": 2, "line-dasharray": [4, 2] },
      });
    }
    mapa.addSource("casas", {
      type: "geojson",
      data: colecao(
        casas.map((c) => ({
          type: "Feature",
          geometry: c.contorno,
          properties: { nao_visitar: c.nao_visitar, tipo: c.tipo },
        })),
      ),
    });
    mapa.addLayer({
      id: "casas",
      type: "fill",
      source: "casas",
      paint: {
        "fill-color": [
          "case",
          ["get", "nao_visitar"],
          VERMELHO,
          ["==", ["get", "tipo"], "moradia_irmao"],
          AZUL,
          ["==", ["get", "tipo"], "salao"],
          VERDE_SALAO,
          DOURADO,
        ],
        "fill-opacity": 0.8,
      },
    });
    mapa.addLayer({
      id: "casas-borda",
      type: "line",
      source: "casas",
      paint: { "line-color": ["case", ["get", "nao_visitar"], VERMELHO, VERDE], "line-width": 1 },
    });

    await new Promise<void>((resolver) => {
      mapa.once("idle", () => resolver());
      mapa.triggerRepaint();
    });

    const imagem = mapa.getCanvas().toDataURL("image/jpeg", 0.92);
    const proj = (p: [number, number]) => {
      const { x, y } = mapa.project(p);
      return { x: x / LARGURA_MAPA, y: y / ALTURA_MAPA };
    };
    return {
      imagem,
      proibidas: casas.filter((c) => c.nao_visitar).map((c) => proj(centro(c.contorno))),
      rotulos: (foco ? [] : d.divisoes).map((v) => ({ texto: v.nome, ...proj(centro(v.contorno)) })),
    };
  } finally {
    mapa.remove();
    recipiente.remove();
  }
}

const sobDia = () => new Date().toLocaleDateString("pt-BR");

/** Gera o cartão do território e devolve o PDF. */
export async function gerarCartaoPdf(d: DadosCartao, o: OpcoesCartao): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const { imagem, proibidas, rotulos } = await desenharMapa(d, o);

  const pdf = await PDFDocument.create();
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pagina = pdf.addPage([842, 595]); // A4 paisagem
  const margem = 28;
  const verde = rgb(...hex(VERDE));
  const cinza = rgb(0.4, 0.4, 0.4);

  const foco = o.divisaoId ? d.divisoes.find((v) => v.id === o.divisaoId) : null;
  const titulo = `Território ${d.numero}${d.nome ? ` · ${d.nome}` : ""}${foco ? ` · ${foco.nome}` : ""}`;
  pagina.drawText(titulo, { x: margem, y: 595 - margem - 18, size: 20, font: negrito, color: verde });
  const casasTotal = d.casas.filter((c) => !foco || c.divisao_id === foco.id).length;
  const linha2 = [
    d.tipo === "rural" ? "Rural" : "Urbano",
    `${casasTotal} ${casasTotal === 1 ? "casa" : "casas"}`,
    o.nomeCongregacao ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
  pagina.drawText(linha2, { x: margem, y: 595 - margem - 34, size: 10, font: fonte, color: cinza });

  // Mapa
  const topoMapa = 595 - margem - 46;
  const baseMapa = margem + 34;
  const alturaMapa = topoMapa - baseMapa;
  const razao = LARGURA_MAPA / ALTURA_MAPA;
  let larguraDes = alturaMapa * razao;
  let alturaDes = alturaMapa;
  if (larguraDes > 842 - 2 * margem) {
    larguraDes = 842 - 2 * margem;
    alturaDes = larguraDes / razao;
  }
  const x0 = margem;
  const y0 = topoMapa - alturaDes;
  const jpg = await pdf.embedJpg(imagem);
  pagina.drawImage(jpg, { x: x0, y: y0, width: larguraDes, height: alturaDes });
  pagina.drawRectangle({ x: x0, y: y0, width: larguraDes, height: alturaDes, borderColor: verde, borderWidth: 0.8 });

  // Nomes das quadras/partes e X das casas "não visitar" sobre a imagem.
  for (const r of rotulos) {
    const w = negrito.widthOfTextAtSize(r.texto, 10);
    const px = x0 + r.x * larguraDes - w / 2;
    const py = y0 + (1 - r.y) * alturaDes - 4;
    pagina.drawRectangle({ x: px - 3, y: py - 2, width: w + 6, height: 14, color: rgb(1, 1, 1), opacity: 0.8 });
    pagina.drawText(r.texto, { x: px, y: py, size: 10, font: negrito, color: verde });
  }
  const vermelho = rgb(...hex(VERMELHO));
  for (const p of proibidas) {
    const cx = x0 + p.x * larguraDes;
    const cy = y0 + (1 - p.y) * alturaDes;
    const t = 4.5;
    pagina.drawLine({ start: { x: cx - t, y: cy - t }, end: { x: cx + t, y: cy + t }, thickness: 1.6, color: rgb(1, 1, 1) });
    pagina.drawLine({ start: { x: cx - t, y: cy + t }, end: { x: cx + t, y: cy - t }, thickness: 1.6, color: rgb(1, 1, 1) });
    pagina.drawLine({ start: { x: cx - t, y: cy - t }, end: { x: cx + t, y: cy + t }, thickness: 0.9, color: vermelho });
    pagina.drawLine({ start: { x: cx - t, y: cy + t }, end: { x: cx + t, y: cy - t }, thickness: 0.9, color: vermelho });
  }

  // Legenda
  let lx = margem;
  const ly = margem + 18;
  const item = (cor: string, texto: string) => {
    pagina.drawRectangle({ x: lx, y: ly - 1, width: 9, height: 9, color: rgb(...hex(cor)) });
    pagina.drawText(texto, { x: lx + 13, y: ly, size: 8.5, font: fonte, color: cinza });
    lx += 13 + fonte.widthOfTextAtSize(texto, 8.5) + 14;
  };
  item(DOURADO, "Casa");
  if (d.casas.some((c) => c.tipo === "moradia_irmao")) item(AZUL, "Moradia de irmão");
  if (d.casas.some((c) => c.tipo === "salao")) item(VERDE_SALAO, "Salão do Reino");
  if (proibidas.length > 0) item(VERMELHO, "Não visitar (X)");

  // Rodapé: fontes do mapa e data
  const fontes = [
    "Mapa: © OpenStreetMap contributors, OpenFreeMap",
    o.usarSatelite && o.satelite?.atribuicao ? o.satelite.atribuicao : null,
    "Casas: VIDA (ODbL) / OpenStreetMap / cadastro da congregação",
  ]
    .filter(Boolean)
    .join(" · ");
  pagina.drawText(fontes, { x: margem, y: margem + 4, size: 7, font: fonte, color: cinza });
  const quando = `Baruk · ${sobDia()}`;
  pagina.drawText(quando, {
    x: 842 - margem - fonte.widthOfTextAtSize(quando, 7),
    y: margem + 4,
    size: 7,
    font: fonte,
    color: cinza,
  });

  return pdf.save();
}
