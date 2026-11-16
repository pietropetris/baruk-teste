"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapaMapLibre } from "maplibre-gl";
import type { FeatureCollection, MultiPolygon, Position } from "geojson";
import { Building2, Layers, Loader2 } from "lucide-react";
import { mostrarConstrucoesDoMapa } from "@/lib/territorios/camadas";
import { interiorAEsquerda } from "@/lib/territorios/cartao";
import type { ConfigMapa } from "@/lib/territorios/config";
import type { CasaCampo, TerritorioCampo } from "../actions";

// Mapa só de leitura para trabalhar o território: limite, quadras e casas
// coloridas pelo estado; o toque numa casa chama onTocar. Sem desenho.

const VERDE = "#173D35";
const DOURADO = "#D8C39A";
const VERMELHO = "#DC2626";
const AZUL = "#2563EB";
const VERDE_AGUA = "#14B8A6";
const ROXO_SALAO = "#7C3AED";
const VERDE_FEITO = "#16A34A";
const AMBAR = "#F59E0B";
const VERDE_PARCIAL = "#86EFAC";

function caixa(poligonos: Position[][][]): LngLatBoundsLike | null {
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

function colecaoCasas(casas: CasaCampo[], estados: Record<string, CasaCampo["estado"]>, dentro: (c: CasaCampo) => boolean): FeatureCollection {
  const unidades = new Map<string, CasaCampo[]>();
  for (const c of casas) {
    if (c.tipo === "unidade" && c.pai_id) unidades.set(c.pai_id, [...(unidades.get(c.pai_id) ?? []), c]);
  }
  return {
    type: "FeatureCollection",
    features: casas
      .filter((c) => c.tipo !== "unidade" && c.tipo !== "condominio")
      .map((c) => {
        // Prédio com unidades: "feito" quando todas as marcáveis foram resolvidas, "parcial" no meio.
        const filhas = (unidades.get(c.id) ?? []).filter((u) => !u.nao_visitar);
        const resolvidas = filhas.filter((u) => estados[u.id]).length;
        const estado =
          filhas.length > 0 ? (resolvidas === filhas.length ? "feito" : resolvidas > 0 ? "parcial" : "") : (estados[c.id] ?? "");
        return {
          type: "Feature" as const,
          geometry: c.contorno,
          properties: { id: c.id, estado, nao_visitar: c.nao_visitar, tipo: c.tipo, dentro: dentro(c) },
        };
      }),
  };
}

function colecaoCondominios(casas: CasaCampo[]): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: casas
      .filter((c) => c.tipo === "condominio")
      .map((c) => ({ type: "Feature" as const, geometry: c.contorno, properties: { id: c.id, nao_visitar: c.nao_visitar } })),
  };
}

export function MapaCampo({
  config,
  territorio,
  divisaoId,
  estados,
  onTocar,
}: {
  config: ConfigMapa;
  territorio: TerritorioCampo;
  /** Quadra/parte em trabalho; nulo = o território inteiro. */
  divisaoId: string | null;
  estados: Record<string, CasaCampo["estado"]>;
  onTocar: (casa: CasaCampo) => void;
}) {
  const elemento = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaMapLibre | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falha, setFalha] = useState(false);
  const [satelite, setSatelite] = useState(false);
  const [construcoes, setConstrucoes] = useState(true);
  const tocarRef = useRef(onTocar);
  const casasRef = useRef(territorio.casas);
  const escopoRef = useRef(divisaoId);
  const estilo = config.estilo;
  const sateliteUrl = config.satelite?.url ?? null;
  const sateliteAtribuicao = config.satelite?.atribuicao ?? "";

  useEffect(() => {
    tocarRef.current = onTocar;
    casasRef.current = territorio.casas;
    escopoRef.current = divisaoId;
  });

  useEffect(() => {
    let cancelado = false;
    (async () => {
      const maplibregl = await import("maplibre-gl");
      if (cancelado || !elemento.current) return;
      maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.js");
      const m = new maplibregl.Map({
        container: elemento.current,
        style: estilo,
        center: [-51, -14],
        zoom: 3.5,
        attributionControl: { compact: true },
      });
      mapa.current = m;
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), "top-right");
      m.on("error", (e) => {
        if (!m.isStyleLoaded()) setFalha(true);
        console.error("Erro no mapa:", e.error?.message);
      });
      m.on("load", () => {
        if (cancelado) return;
        if (sateliteUrl) {
          const primeiroRotulo = m.getStyle().layers.find((c) => c.type === "symbol")?.id;
          m.addSource("satelite", { type: "raster", tiles: [sateliteUrl], tileSize: 256, attribution: sateliteAtribuicao });
          m.addLayer({ id: "satelite", type: "raster", source: "satelite", layout: { visibility: "none" } }, primeiroRotulo);
        }
        const vazio = { type: "FeatureCollection", features: [] } as FeatureCollection;
        m.addSource("limite", { type: "geojson", data: vazio });
        m.addLayer({ id: "limite-borda", type: "line", source: "limite", paint: { "line-color": VERDE, "line-width": 3 } });
        m.addSource("divisoes", { type: "geojson", data: vazio });
        m.addLayer({
          id: "divisoes-fundo",
          type: "fill",
          source: "divisoes",
          paint: { "fill-color": DOURADO, "fill-opacity": ["case", ["get", "ativa"], 0.2, 0.03] },
        });
        m.addLayer({
          id: "divisoes-borda",
          type: "line",
          source: "divisoes",
          paint: { "line-color": VERDE, "line-width": ["case", ["get", "ativa"], 3, 1.5], "line-offset": -1, "line-dasharray": [4, 2] },
        });
        m.addSource("condominios", { type: "geojson", data: vazio });
        m.addLayer({
          id: "condominios-borda",
          type: "line",
          source: "condominios",
          paint: { "line-color": ["case", ["get", "nao_visitar"], VERMELHO, VERDE_AGUA], "line-width": 2 },
        });
        m.addSource("casas", { type: "geojson", data: vazio });
        m.addLayer({
          id: "casas-fundo",
          type: "fill",
          source: "casas",
          paint: {
            "fill-color": [
              "case",
              ["get", "nao_visitar"],
              VERMELHO,
              ["==", ["get", "estado"], "feito"],
              VERDE_FEITO,
              ["==", ["get", "estado"], "nao_encontrado"],
              AMBAR,
              ["==", ["get", "estado"], "parcial"],
              VERDE_PARCIAL,
              ["==", ["get", "tipo"], "moradia_irmao"],
              AZUL,
              ["==", ["get", "tipo"], "salao"],
              ROXO_SALAO,
              DOURADO,
            ],
            "fill-opacity": ["case", ["get", "dentro"], 0.75, 0.2],
          },
        });
        m.addLayer({
          id: "casas-borda",
          type: "line",
          source: "casas",
          paint: {
            "line-color": ["case", ["get", "nao_visitar"], VERMELHO, ["==", ["get", "tipo"], "predio"], AZUL, VERDE],
            "line-width": ["case", ["==", ["get", "tipo"], "predio"], 2.5, 1],
          },
        });
        m.on("click", "casas-fundo", (e) => {
          const id = e.features?.[0]?.properties?.id as string | undefined;
          const casa = casasRef.current.find((c) => c.id === id);
          if (casa) tocarRef.current(casa);
        });
        m.on("mouseenter", "casas-fundo", () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", "casas-fundo", () => (m.getCanvas().style.cursor = ""));
        setPronto(true);
      });
    })().catch((e) => {
      console.error("Erro ao abrir o mapa:", e);
      setFalha(true);
    });
    return () => {
      cancelado = true;
      mapa.current?.remove();
      mapa.current = null;
      setPronto(false);
    };
  }, [estilo, sateliteUrl, sateliteAtribuicao]);

  // Limite e quadras; enquadra a quadra em trabalho (ou o território).
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    (m.getSource("limite") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: [{ type: "Feature", geometry: territorio.limite, properties: {} }],
    });
    (m.getSource("divisoes") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: territorio.divisoes.map((d) => ({
        type: "Feature",
        geometry: interiorAEsquerda(d.contorno),
        properties: { id: d.id, ativa: divisaoId === null || d.id === divisaoId },
      })),
    });
    const foco = divisaoId ? territorio.divisoes.find((d) => d.id === divisaoId)?.contorno : null;
    const limites = caixa(((foco ?? territorio.limite) as MultiPolygon).coordinates);
    if (limites) m.fitBounds(limites, { padding: 40, maxZoom: 19, duration: 500 });
  }, [pronto, territorio, divisaoId]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    (m.getSource("casas") as GeoJSONSource).setData(
      colecaoCasas(territorio.casas, estados, (c) => divisaoId === null || c.divisao_id === divisaoId),
    );
    (m.getSource("condominios") as GeoJSONSource).setData(colecaoCondominios(territorio.casas));
  }, [pronto, territorio.casas, estados, divisaoId]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m || !sateliteUrl) return;
    m.setLayoutProperty("satelite", "visibility", satelite ? "visible" : "none");
    m.setPaintProperty("limite-borda", "line-color", satelite ? "#FFFFFF" : VERDE);
    m.setPaintProperty("divisoes-borda", "line-color", satelite ? DOURADO : VERDE);
  }, [pronto, satelite, sateliteUrl]);

  useEffect(() => {
    const m = mapa.current;
    if (pronto && m) mostrarConstrucoesDoMapa(m, construcoes);
  }, [pronto, construcoes]);

  return (
    <div className="relative h-[55vh] min-h-72 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <div ref={elemento} className="h-full w-full" />
      {!pronto && !falha && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">
          <Loader2 className="mr-2 size-4 animate-spin" /> Abrindo o mapa…
        </div>
      )}
      {falha && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-600">
          Não foi possível abrir o mapa. Confira a internet.
        </div>
      )}
      {pronto && (
        <div className="absolute top-2 left-2 z-10 flex gap-2">
          {config.satelite && (
            <button
              type="button"
              onClick={() => setSatelite((s) => !s)}
              className="flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
            >
              <Layers className="size-4" />
              {satelite ? "Mapa" : "Satélite"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setConstrucoes((c) => !c)}
            aria-pressed={construcoes}
            className="flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
          >
            <Building2 className="size-4" />
            {construcoes ? "Ocultar prédios do mapa" : "Exibir prédios do mapa"}
          </button>
        </div>
      )}
    </div>
  );
}
