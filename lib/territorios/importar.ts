// Busca de casas e construções para importar num território (só no
// navegador; nada passa pelo servidor do Baruk até a pessoa confirmar).
//   * VIDA (Google + Microsoft + OSM combinados, GeoParquet no Source
//     Cooperative): acha o país (busca reversa no Photon), o arquivo da
//     célula S2 que cobre o território e lê só os blocos cuja caixa cruza a
//     do território (hyparquet, leitura por trechos).
//   * OpenStreetMap: consulta à API Overpass pela caixa do território.
// Depois, fica só o que tem o centro dentro do limite e a área mínima.

import type { MultiPolygon, Polygon, Position } from "geojson";
import { ISO3 } from "./paises";

export type OrigemImportada = "vida_google" | "vida_microsoft" | "vida_osm" | "osm";

export type Candidata = { contorno: Polygon; origem: OrigemImportada; area: number };

export type FontesCasas = { vida: string; overpass: string; busca: string };

type Caixa = [number, number, number, number]; // oeste, sul, leste, norte

function caixaDe(limite: MultiPolygon): Caixa {
  let [o, s, l, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of limite.coordinates)
    for (const [x, y] of p[0]) {
      o = Math.min(o, x);
      s = Math.min(s, y);
      l = Math.max(l, x);
      n = Math.max(n, y);
    }
  return [o, s, l, n];
}

function dentroDoAnel([x, y]: Position, anel: Position[]): boolean {
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

export function pontoNoLimite(p: Position, limite: MultiPolygon): boolean {
  return limite.coordinates.some(
    (poligono) => dentroDoAnel(p, poligono[0]) && !poligono.slice(1).some((buraco) => dentroDoAnel(p, buraco)),
  );
}

/** Centro aproximado (média dos vértices do anel externo). */
function centro(p: Polygon): Position {
  const anel = p.coordinates[0].slice(0, -1);
  const soma = anel.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]);
  return [soma[0] / anel.length, soma[1] / anel.length];
}

/** Área em m² (projeção local, suficiente para casas). */
export function areaM2(p: Polygon): number {
  const anel = p.coordinates[0];
  const lat0 = (anel[0][1] * Math.PI) / 180;
  const mx = 111320 * Math.cos(lat0);
  const my = 110540;
  let soma = 0;
  for (let i = 0; i < anel.length - 1; i++) {
    soma += anel[i][0] * mx * anel[i + 1][1] * my - anel[i + 1][0] * mx * anel[i][1] * my;
  }
  return Math.abs(soma / 2);
}

const arredondar = (p: Polygon): Polygon => ({
  type: "Polygon",
  coordinates: p.coordinates.map((anel) => anel.map(([x, y]) => [Math.round(x * 1e7) / 1e7, Math.round(y * 1e7) / 1e7])),
});

function filtrar(lista: Candidata[], limite: MultiPolygon, areaMinima: number): Candidata[] {
  return lista
    .filter((c) => c.area >= areaMinima && pontoNoLimite(centro(c.contorno), limite))
    .map((c) => ({ ...c, contorno: arredondar(c.contorno) }));
}

// ---- VIDA ------------------------------------------------------------------

async function paisDe(urlBusca: string, [lon, lat]: Position): Promise<string> {
  const r = await fetch(`${urlBusca}/reverse?lat=${lat}&lon=${lon}`);
  if (!r.ok) throw new Error("Não foi possível descobrir o país do território.");
  const dados = (await r.json()) as { features: { properties: { countrycode?: string } }[] };
  const iso3 = ISO3[dados.features[0]?.properties.countrycode?.toUpperCase() ?? ""];
  if (!iso3) throw new Error("Não foi possível descobrir o país do território.");
  return iso3;
}

/** Arquivos da VIDA (célula S2) do país que cobrem algum ponto dado. */
async function arquivosVida(base: string, pais: string, pontos: Position[]): Promise<string[]> {
  const { S2 } = await import("s2-geometry");
  const url = new URL(base);
  const [, dono, ...resto] = url.pathname.split("/");
  const prefixo = `${resto.join("/")}/geoparquet/by_country_s2/country_iso=${pais}/`;
  const chaves: string[] = [];
  let continuar = "";
  do {
    const lista = new URL(`${url.origin}/${dono}`);
    lista.searchParams.set("list-type", "2");
    lista.searchParams.set("prefix", prefixo);
    if (continuar) lista.searchParams.set("continuation-token", continuar);
    const r = await fetch(lista);
    if (!r.ok) throw new Error("Não foi possível listar os arquivos da VIDA.");
    const xml = await r.text();
    chaves.push(...[...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]));
    continuar = xml.match(/<NextContinuationToken>([^<]+)</)?.[1] ?? "";
  } while (continuar);

  const UM = BigInt(1);
  const folhas = pontos.map(([lon, lat]) => BigInt(S2.keyToId(S2.latLngToKey(lat, lon, 30))));
  const escolhidas = chaves.filter((chave) => {
    const id = chave.match(/(\d+)\.parquet$/)?.[1];
    if (!id) return false;
    const celula = BigInt(id);
    const lsb = celula & -celula;
    return folhas.some((f) => f >= celula - lsb + UM && f <= celula + lsb - UM);
  });
  return escolhidas.map((chave) => `${url.origin}/${dono}/${chave}`);
}

type LinhaVida = { bf_source: string; area_in_meters: number; geometry: Polygon | MultiPolygon | null };

const ORIGEM_VIDA: Record<string, OrigemImportada> = {
  google: "vida_google",
  microsoft: "vida_microsoft",
  osm: "vida_osm",
};

export async function buscarVida(
  limite: MultiPolygon,
  fontes: FontesCasas,
  areaMinima: number,
  progresso: (texto: string) => void,
): Promise<Candidata[]> {
  const [o, s, l, n] = caixaDe(limite);
  progresso("Descobrindo o país…");
  const pais = await paisDe(fontes.busca, [(o + l) / 2, (s + n) / 2]);
  progresso("Procurando os arquivos da região…");
  const arquivos = await arquivosVida(fontes.vida, pais, [
    [o, s],
    [o, n],
    [l, s],
    [l, n],
    [(o + l) / 2, (s + n) / 2],
  ]);
  if (arquivos.length === 0) throw new Error("A VIDA não tem dados para esta região.");

  const { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } = await import("hyparquet");
  const { compressors } = await import("hyparquet-compressors");
  const lista: Candidata[] = [];

  for (const url of arquivos) {
    const arquivo = await asyncBufferFromUrl({ url });
    const metadados = await parquetMetadataAsync(arquivo);
    const estatistica = (grupo: (typeof metadados.row_groups)[number], coluna: string) =>
      grupo.columns.find((c) => c.meta_data?.path_in_schema.join(".") === coluna)?.meta_data?.statistics;

    // Blocos (grupos de linhas) cuja caixa cruza a do território.
    const trechos: [number, number][] = [];
    let inicio = 0;
    for (const grupo of metadados.row_groups) {
      const fim = inicio + Number(grupo.num_rows);
      const xmin = Number(estatistica(grupo, "bbox.xmin")?.min_value);
      const xmax = Number(estatistica(grupo, "bbox.xmax")?.max_value);
      const ymin = Number(estatistica(grupo, "bbox.ymin")?.min_value);
      const ymax = Number(estatistica(grupo, "bbox.ymax")?.max_value);
      if (!(xmin > l || xmax < o || ymin > n || ymax < s)) trechos.push([inicio, fim]);
      inicio = fim;
    }

    for (const [i, [rowStart, rowEnd]] of trechos.entries()) {
      progresso(`Lendo as construções (${i + 1} de ${trechos.length})…`);
      const linhas = (await parquetReadObjects({
        file: arquivo,
        metadata: metadados,
        rowStart,
        rowEnd,
        columns: ["bf_source", "area_in_meters", "geometry"],
        compressors,
      })) as LinhaVida[];
      for (const linha of linhas) {
        const g = linha.geometry;
        const origem = ORIGEM_VIDA[linha.bf_source];
        if (!g || !origem) continue;
        const contorno: Polygon | null =
          g.type === "Polygon"
            ? g
            : g.coordinates.length === 1
              ? { type: "Polygon", coordinates: g.coordinates[0] }
              : null;
        if (!contorno) continue;
        const [x, y] = contorno.coordinates[0][0];
        if (x < o || x > l || y < s || y > n) continue;
        lista.push({ contorno, origem, area: linha.area_in_meters ?? areaM2(contorno) });
      }
    }
  }
  return filtrar(lista, limite, areaMinima);
}

// ---- OpenStreetMap (Overpass) -------------------------------------------------

export async function buscarOsm(
  limite: MultiPolygon,
  fontes: FontesCasas,
  areaMinima: number,
  progresso: (texto: string) => void,
): Promise<Candidata[]> {
  const [o, s, l, n] = caixaDe(limite);
  progresso("Consultando o OpenStreetMap…");
  const consulta = `[out:json][timeout:60];way["building"](${s},${o},${n},${l});out geom;`;
  const r = await fetch(fontes.overpass, { method: "POST", body: new URLSearchParams({ data: consulta }) });
  if (!r.ok) throw new Error("O OpenStreetMap não respondeu. Tente de novo em alguns minutos.");
  const dados = (await r.json()) as { elements: { type: string; geometry?: { lat: number; lon: number }[] }[] };
  const lista: Candidata[] = [];
  for (const e of dados.elements) {
    const pontos = e.geometry;
    if (e.type !== "way" || !pontos || pontos.length < 4) continue;
    const anel = pontos.map((p) => [p.lon, p.lat]);
    const [a, b] = [anel[0], anel[anel.length - 1]];
    if (a[0] !== b[0] || a[1] !== b[1]) continue;
    const contorno: Polygon = { type: "Polygon", coordinates: [anel] };
    lista.push({ contorno, origem: "osm", area: areaM2(contorno) });
  }
  return filtrar(lista, limite, areaMinima);
}
