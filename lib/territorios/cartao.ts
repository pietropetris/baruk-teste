import type { FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import type { StyleSpecification } from "maplibre-gl";
import { mostrarConstrucoesDoMapa } from "./camadas";

// Cartão do território em PDF (A4 paisagem), feito no navegador: o mapa é
// desenhado fora da tela com o MapLibre, vira imagem e entra no PDF (pdf-lib)
// com título, legenda e a atribuição das fontes. Nada sai do aparelho.
// "Não visitar" aparece só em vermelho: nunca o motivo nem observações.

export type DadosCartao = {
  numero: string;
  nome: string | null;
  tipo: "urbano" | "rural";
  limite: MultiPolygon;
  divisoes: { id: string; nome: string; ordem: number; contorno: MultiPolygon }[];
  casas: {
    contorno: Polygon;
    nao_visitar: boolean;
    tipo: "casa" | "moradia_irmao" | "salao" | "predio" | "condominio" | "unidade";
    divisao_id: string | null;
  }[];
};

export type OpcoesCartao = {
  estilo: string;
  /** Se informado, só esta quadra/parte entra no cartão. */
  divisaoId?: string | null;
  nomeCongregacao?: string | null;
  /** Desenha as casas cadastradas no Baruk (padrão: sim). */
  mostrarCasas?: boolean;
  /** Mantém as construções do mapa-base (escolas, hospitais, prédios…; padrão: sim). */
  mostrarConstrucoes?: boolean;
  /** Mostra as casas "não visitar" em vermelho; desligado, saem como casa comum (padrão: sim). */
  mostrarNaoVisitar?: boolean;
  /** Mostra moradias de irmão em azul; desligado, saem como casa comum (padrão: sim). */
  mostrarIrmaos?: boolean;
  /** Contorno principal do território (padrão: sim; some quando só as quadras importam). */
  mostrarContorno?: boolean;
  /** Linhas das quadras/partes (padrão: sim). Sem o contorno, são contínuas; com ele, tracejadas. */
  mostrarQuadras?: boolean;
  /** Nomes das quadras/partes sobre o mapa (padrão: sim). */
  mostrarNomesQuadras?: boolean;
  /** Gira o mapa (ignora o norte) para o território preencher o máximo do cartão (padrão: não). */
  girarMapa?: boolean;
  /** Esmaece o mapa fora do território (ou da quadra) escolhido (padrão: sim). */
  esmaecerFora?: boolean;
};

export type ItemLegenda = { cor: string; texto: string };

const VERDE = "#173D35";
const DOURADO = "#D8C39A";
const VERMELHO = "#DC2626";
const AZUL = "#2563EB";
const ROXO_SALAO = "#7C3AED";
const VERDE_AGUA = "#14B8A6";

/** Folga mínima, em pixels, entre o contorno e a borda do mapa. */
const MARGEM_MAPA = 12;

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

/** Área com sinal do anel (positiva = anti-horário). */
function areaComSinal(anel: Position[]) {
  let a = 0;
  for (let i = 0; i < anel.length - 1; i++) a += anel[i][0] * anel[i + 1][1] - anel[i + 1][0] * anel[i][1];
  return a / 2;
}

/**
 * Anéis externos anti-horários e furos horários: o interior fica sempre à esquerda
 * de quem percorre a linha, então `line-offset` negativo desenha a borda por dentro.
 */
export function interiorAEsquerda(g: MultiPolygon): MultiPolygon {
  return {
    type: "MultiPolygon",
    coordinates: g.coordinates.map((poligono) =>
      poligono.map((anel, i) => {
        const antiHorario = areaComSinal(anel) > 0;
        return (i === 0 ? antiHorario : !antiHorario) ? anel : [...anel].reverse();
      }),
    ),
  };
}

/**
 * Gira o mapa e ajusta o zoom e o centro para o território ocupar o máximo da
 * área do cartão. Testa ângulos de -90° a 90° (o texto do mapa continua legível)
 * e fica com o que dá o maior zoom.
 */
function ajustarGirado(mapa: import("maplibre-gl").Map, pontos: Position[]) {
  const area = (bearing: number) => {
    mapa.jumpTo({ bearing, pitch: 0 });
    let [o, s, l, n] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of pontos) {
      const { x, y } = mapa.project([p[0], p[1]]);
      o = Math.min(o, x);
      s = Math.min(s, y);
      l = Math.max(l, x);
      n = Math.max(n, y);
    }
    const w = Math.max(l - o, 1);
    const h = Math.max(n - s, 1);
    return { escala: Math.min((LARGURA_MAPA - 2 * MARGEM_MAPA) / w, (ALTURA_MAPA - 2 * MARGEM_MAPA) / h), cx: (o + l) / 2, cy: (s + n) / 2 };
  };
  let melhor = 0;
  let maior = -Infinity;
  for (let b = -90; b <= 90; b += 2) {
    const { escala } = area(b);
    if (escala > maior + 1e-9) {
      maior = escala;
      melhor = b;
    }
  }
  // Duas passadas: o zoom muda a posição do centro na tela.
  for (let i = 0; i < 2; i++) {
    const { escala, cx, cy } = area(melhor);
    const centro = mapa.unproject([cx, cy]);
    mapa.jumpTo({ bearing: melhor, center: centro, zoom: Math.min(19, mapa.getZoom() + Math.log2(escala)) });
  }
}

function hex(cor: string) {
  const n = parseInt(cor.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] as const;
}

/** Desenha o mapa fora da tela e devolve a imagem (JPEG) e os pontos projetados. */
export async function desenharMapaCartao(d: DadosCartao, o: OpcoesCartao) {
  const maplibregl = await import("maplibre-gl");
  maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.js");

  const recipiente = document.createElement("div");
  recipiente.style.cssText = `position:fixed;left:-10000px;top:0;width:${LARGURA_MAPA}px;height:${ALTURA_MAPA}px`;
  document.body.appendChild(recipiente);

  const foco = o.divisaoId ? d.divisoes.find((v) => v.id === o.divisaoId) : null;
  const mostrarNaoVisitar = o.mostrarNaoVisitar ?? true;
  const mostrarIrmaos = o.mostrarIrmaos ?? true;
  const casas = (o.mostrarCasas === false ? [] : d.casas.filter((c) => c.tipo !== "unidade" && (!foco || c.divisao_id === foco.id))).map((c) => ({
    ...c,
    nao_visitar: mostrarNaoVisitar && c.nao_visitar,
    tipo: c.tipo === "moradia_irmao" && !mostrarIrmaos ? ("casa" as const) : c.tipo,
  }));
  const limites = caixa(((foco?.contorno ?? d.limite) as MultiPolygon).coordinates);
  if (!limites) {
    recipiente.remove();
    throw new Error("Território sem limite.");
  }

  const mapa = new maplibregl.Map({
    container: recipiente,
    style: o.estilo as unknown as StyleSpecification | string,
    bounds: limites,
    fitBoundsOptions: { padding: MARGEM_MAPA, maxZoom: 19 },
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

    if (o.mostrarConstrucoes === false) {
      // Esconde as construções do mapa-base pela camada de dados (não pelo id,
      // que muda conforme o estilo configurado).
      mostrarConstrucoesDoMapa(mapa, false);
    }

    if (o.girarMapa) {
      const base = ((foco?.contorno ?? d.limite) as MultiPolygon).coordinates;
      ajustarGirado(mapa, base.flatMap((p) => p[0]));
    }

    const colecao = (features: FeatureCollection["features"]): FeatureCollection => ({ type: "FeatureCollection", features });
    const mostrarQuadras = o.mostrarQuadras ?? true;
    // Com uma quadra em foco ela é a unidade do cartão: sempre tem borda contínua.
    const desenharContorno = !foco && (o.mostrarContorno ?? true);
    const quadrasNoMapa = foco ? [foco.contorno] : mostrarQuadras ? d.divisoes.map((v) => v.contorno) : [];
    const soQuadras = !desenharContorno && quadrasNoMapa.length > 0;

    if (o.esmaecerFora ?? true) {
      // Véu branco sobre tudo o que está fora do território, da quadra em foco ou,
      // sem o contorno, das quadras.
      const area = soQuadras && !foco ? quadrasNoMapa : [(foco?.contorno ?? d.limite) as MultiPolygon];
      const buracos = area.flatMap((g) => g.coordinates.map((p) => [...p[0]].reverse()));
      mapa.addSource("esmaecer", {
        type: "geojson",
        data: colecao([
          {
            type: "Feature",
            properties: {},
            geometry: {
              type: "Polygon",
              coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...buracos],
            },
          },
        ]),
      });
      mapa.addLayer({
        id: "esmaecer",
        type: "fill",
        source: "esmaecer",
        paint: { "fill-color": "#FFFFFF", "fill-opacity": 0.65 },
      });
    }
    if (desenharContorno) {
      mapa.addSource("limite", {
        type: "geojson",
        data: colecao([{ type: "Feature", geometry: interiorAEsquerda(d.limite), properties: {} }]),
      });
      mapa.addLayer({
        id: "limite",
        type: "line",
        source: "limite",
        // Borda por dentro: não cobre as ruas nem os nomes delas.
        paint: { "line-color": VERDE, "line-width": 4, "line-offset": -2 },
      });
    }
    if (quadrasNoMapa.length > 0) {
      mapa.addSource("divisoes", {
        type: "geojson",
        data: colecao(quadrasNoMapa.map((g) => ({ type: "Feature", geometry: interiorAEsquerda(g), properties: {} }))),
      });
      mapa.addLayer({
        id: "divisoes",
        type: "line",
        source: "divisoes",
        paint: {
          "line-color": VERDE,
          "line-width": soQuadras || foco ? 3 : 2,
          "line-offset": soQuadras || foco ? -1.5 : -1,
          // Tracejadas só quando o contorno principal também aparece.
          ...(soQuadras || foco ? {} : { "line-dasharray": [4, 2] }),
        },
      });
    }
    mapa.addSource("casas", {
      type: "geojson",
      data: colecao(
        casas.filter((c) => c.tipo !== "condominio").map((c) => ({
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
          ROXO_SALAO,
          DOURADO,
        ],
        "fill-opacity": 0.8,
      },
    });
    // Condomínio: só o contorno verde-água, sem preencher (as casas aparecem dentro).
    mapa.addSource("condominios", {
      type: "geojson",
      data: colecao(
        casas
          .filter((c) => c.tipo === "condominio")
          .map((c) => ({ type: "Feature", geometry: c.contorno, properties: { nao_visitar: c.nao_visitar } })),
      ),
    });
    mapa.addLayer({
      id: "condominios-borda",
      type: "line",
      source: "condominios",
      paint: {
        "line-color": ["case", ["get", "nao_visitar"], VERMELHO, VERDE_AGUA],
        "line-width": 2,
      },
    });
    mapa.addLayer({
      id: "casas-borda",
      type: "line",
      source: "casas",
      paint: {
        "line-color": ["case", ["get", "nao_visitar"], VERMELHO, ["==", ["get", "tipo"], "predio"], AZUL, VERDE],
        "line-width": ["case", ["==", ["get", "tipo"], "predio"], 2.5, 1],
      },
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
      casas,
      rotulos: (foco || o.mostrarNomesQuadras === false ? [] : d.divisoes).map((v) => ({ texto: v.nome, ...proj(centro(v.contorno)) })),
    };
  } finally {
    mapa.remove();
    recipiente.remove();
  }
}

/** Título e subtítulo do cartão (usados no PDF e na pré-visualização). */
export function textosCartao(d: DadosCartao, o: OpcoesCartao) {
  const foco = o.divisaoId ? d.divisoes.find((v) => v.id === o.divisaoId) : null;
  const titulo = `Território ${d.numero}${d.nome ? ` · ${d.nome}` : ""}${foco ? ` · ${foco.nome}` : ""}`;
  const total = d.casas.filter(
    (c) => c.tipo !== "unidade" && c.tipo !== "condominio" && (!foco || c.divisao_id === foco.id),
  ).length;
  const subtitulo = [
    d.tipo === "rural" ? "Rural" : "Urbano",
    o.mostrarCasas === false ? null : `${total} ${total === 1 ? "casa" : "casas"}`,
    o.nomeCongregacao ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
  return { titulo, subtitulo };
}

/** Itens da legenda conforme as casas realmente desenhadas. */
export function legendaCartao(casas: { tipo: string; nao_visitar: boolean }[]): ItemLegenda[] {
  const itens: ItemLegenda[] = [];
  if (casas.some((c) => !["predio", "condominio"].includes(c.tipo))) itens.push({ cor: DOURADO, texto: "Casa" });
  if (casas.some((c) => c.tipo === "predio")) itens.push({ cor: AZUL, texto: "Prédio (contorno azul)" });
  if (casas.some((c) => c.tipo === "condominio")) itens.push({ cor: VERDE_AGUA, texto: "Condomínio (contorno verde-água)" });
  if (casas.some((c) => c.tipo === "moradia_irmao")) itens.push({ cor: AZUL, texto: "Moradia de irmão" });
  if (casas.some((c) => c.tipo === "salao")) itens.push({ cor: ROXO_SALAO, texto: "Salão do Reino" });
  if (casas.some((c) => c.nao_visitar)) itens.push({ cor: VERMELHO, texto: "Não visitar" });
  return itens;
}

const sobDia = () => new Date().toLocaleDateString("pt-BR");

/** Gera o cartão do território e devolve o PDF. */
export async function gerarCartaoPdf(d: DadosCartao, o: OpcoesCartao): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const { imagem, casas: casasDesenhadas, rotulos } = await desenharMapaCartao(d, o);

  const pdf = await PDFDocument.create();
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pagina = pdf.addPage([842, 595]); // A4 paisagem
  const margem = 28;
  const verde = rgb(...hex(VERDE));
  const cinza = rgb(0.4, 0.4, 0.4);

  const { titulo, subtitulo: linha2 } = textosCartao(d, o);
  pagina.drawText(titulo, { x: margem, y: 595 - margem - 18, size: 20, font: negrito, color: verde });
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

  // Nomes das quadras/partes sobre a imagem.
  for (const r of rotulos) {
    const w = negrito.widthOfTextAtSize(r.texto, 10);
    const px = x0 + r.x * larguraDes - w / 2;
    const py = y0 + (1 - r.y) * alturaDes - 4;
    pagina.drawRectangle({ x: px - 3, y: py - 2, width: w + 6, height: 14, color: rgb(1, 1, 1), opacity: 0.8 });
    pagina.drawText(r.texto, { x: px, y: py, size: 10, font: negrito, color: verde });
  }

  // Legenda
  let lx = margem;
  const ly = margem + 18;
  const item = (cor: string, texto: string) => {
    pagina.drawRectangle({ x: lx, y: ly - 1, width: 9, height: 9, color: rgb(...hex(cor)) });
    pagina.drawText(texto, { x: lx + 13, y: ly, size: 8.5, font: fonte, color: cinza });
    lx += 13 + fonte.widthOfTextAtSize(texto, 8.5) + 14;
  };
  for (const l of legendaCartao(casasDesenhadas)) item(l.cor, l.texto);

  // Rodapé: fontes do mapa e data
  const fontes = [
    "Mapa: © OpenStreetMap contributors, OpenFreeMap",
    o.mostrarCasas === false ? null : "Casas: VIDA (ODbL) / OpenStreetMap / cadastro da congregação",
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

/** Só o mapa (sem título, legenda nem moldura), em JPEG, para colar nos cartões de território. */
export async function gerarMapaJpeg(d: DadosCartao, o: OpcoesCartao): Promise<Blob> {
  const { imagem, rotulos } = await desenharMapaCartao(d, o);
  const figura = await new Promise<HTMLImageElement>((resolver, rejeitar) => {
    const img = new Image();
    img.onload = () => resolver(img);
    img.onerror = () => rejeitar(new Error("Não foi possível montar a imagem."));
    img.src = imagem;
  });
  const tela = document.createElement("canvas");
  tela.width = figura.width;
  tela.height = figura.height;
  const c = tela.getContext("2d");
  if (!c) throw new Error("Não foi possível montar a imagem.");
  c.drawImage(figura, 0, 0);
  // Nomes das quadras (quando ligados) ficam gravados na imagem.
  const px = figura.width / LARGURA_MAPA;
  c.font = `bold ${Math.round(10 * 1.6 * px)}px Helvetica, Arial, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const r of rotulos) {
    const x = r.x * figura.width;
    const y = r.y * figura.height;
    const w = c.measureText(r.texto).width;
    c.fillStyle = "rgba(255,255,255,0.85)";
    c.fillRect(x - w / 2 - 6 * px, y - 11 * px, w + 12 * px, 22 * px);
    c.fillStyle = VERDE;
    c.fillText(r.texto, x, y);
  }
  return new Promise<Blob>((resolver, rejeitar) =>
    tela.toBlob((b) => (b ? resolver(b) : rejeitar(new Error("Não foi possível gerar o JPEG."))), "image/jpeg", 0.93),
  );
}
