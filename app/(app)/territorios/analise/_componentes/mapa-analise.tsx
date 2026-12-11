"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapaMapLibre } from "maplibre-gl";
import type { FeatureCollection, Position } from "geojson";
import { Layers, Loader2 } from "lucide-react";
import type { ConfigMapa } from "@/lib/territorios/config";
import type { MapaAnalise } from "../actions";
import { COR, Legenda } from "./graficos";

// Mapa só de leitura da Análise: limite e quadras dos territórios e as casas pela cor do estado
// na atividade (feito, não encontrado, pendente, não visitar).

const VERDE = "#173D35";

function caixa(pontos: Position[]): LngLatBoundsLike | null {
  let [o, s, l, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pontos) {
    o = Math.min(o, x);
    s = Math.min(s, y);
    l = Math.max(l, x);
    n = Math.max(n, y);
  }
  return Number.isFinite(o)
    ? [
        [o, s],
        [l, n],
      ]
    : null;
}

const pontosDe = (g: { coordinates: unknown }): Position[] => (g.coordinates as number[][][][]).flat(2) as Position[];

export function MapaAnalise({
  config,
  dados,
  carregando,
}: {
  config: ConfigMapa;
  dados: MapaAnalise | null;
  carregando: boolean;
}) {
  const elemento = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaMapLibre | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falha, setFalha] = useState(false);
  const [satelite, setSatelite] = useState(false);
  const estilo = config.estilo;
  const sateliteUrl = config.satelite?.url ?? null;
  const sateliteAtribuicao = config.satelite?.atribuicao ?? "";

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
      m.on("error", (e) => {
        if (!m.isStyleLoaded()) setFalha(true);
        console.error("Erro no mapa:", e.error?.message);
      });
      m.on("load", () => {
        if (cancelado) return;
        if (sateliteUrl) {
          const primeiroRotulo = m.getStyle().layers.find((c) => c.type === "symbol")?.id;
          m.addSource("satelite", {
            type: "raster",
            tiles: [sateliteUrl],
            tileSize: 256,
            attribution: sateliteAtribuicao,
          });
          m.addLayer(
            {
              id: "satelite",
              type: "raster",
              source: "satelite",
              layout: { visibility: "none" },
            },
            primeiroRotulo,
          );
        }
        const vazio = {
          type: "FeatureCollection",
          features: [],
        } as FeatureCollection;
        m.addSource("limites", { type: "geojson", data: vazio });
        m.addLayer({
          id: "limites-borda",
          type: "line",
          source: "limites",
          paint: { "line-color": VERDE, "line-width": 3 },
        });
        m.addSource("quadras", { type: "geojson", data: vazio });
        m.addLayer({
          id: "quadras-borda",
          type: "line",
          source: "quadras",
          paint: {
            "line-color": VERDE,
            "line-width": 1.5,
            "line-dasharray": [4, 2],
          },
        });
        m.addSource("casas", { type: "geojson", data: vazio });
        m.addLayer({
          id: "casas-fundo",
          type: "fill",
          source: "casas",
          paint: {
            "fill-color": [
              "match",
              ["get", "estado"],
              "feito",
              COR.feito,
              "nao_encontrado",
              COR.nao_encontrado,
              "nao_visitar",
              COR.nao_visitar,
              COR.pendente,
            ],
            "fill-opacity": 0.8,
          },
        });
        m.addLayer({
          id: "casas-borda",
          type: "line",
          source: "casas",
          paint: { "line-color": "#334155", "line-width": 0.6 },
        });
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

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    const territorios = dados?.territorios ?? [];
    (m.getSource("limites") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: territorios.map((t) => ({
        type: "Feature",
        geometry: t.limite,
        properties: { id: t.id },
      })),
    });
    (m.getSource("quadras") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: territorios.flatMap((t) =>
        t.divisoes.map((d) => ({
          type: "Feature" as const,
          geometry: d.contorno,
          properties: { id: d.id },
        })),
      ),
    });
    // Uma casa por atividade: se a mesma casa aparece em várias, vale a última (mais recente na lista).
    const casas = dados?.casas ?? [];
    (m.getSource("casas") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: casas.map((c) => ({
        type: "Feature",
        geometry: c.contorno,
        properties: { id: c.id, estado: c.estado },
      })),
    });
    const pontos = territorios.length
      ? territorios.flatMap((t) => pontosDe(t.limite))
      : casas.flatMap((c) => c.contorno.coordinates.flat());
    const limites = caixa(pontos);
    if (limites) m.fitBounds(limites, { padding: 40, maxZoom: 19, duration: 500 });
  }, [pronto, dados]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m || !sateliteUrl) return;
    m.setLayoutProperty("satelite", "visibility", satelite ? "visible" : "none");
    m.setPaintProperty("limites-borda", "line-color", satelite ? "#FFFFFF" : VERDE);
  }, [pronto, satelite, sateliteUrl]);

  return (
    <div className="space-y-2">
      <div className="relative h-[55vh] min-h-72 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 lg:h-[28rem]">
        <div ref={elemento} className="h-full w-full" />
        {(!pronto && !falha) || carregando ? (
          <div className="absolute inset-0 flex items-center justify-center bg-white/40 text-sm text-slate-600">
            <Loader2 className="mr-2 size-4 animate-spin" /> {pronto ? "Carregando as casas…" : "Abrindo o mapa…"}
          </div>
        ) : null}
        {falha && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-600">
            Não foi possível abrir o mapa. Confira a internet.
          </div>
        )}
        {pronto && config.satelite && (
          <button
            type="button"
            onClick={() => setSatelite((s) => !s)}
            className="absolute top-2 left-2 z-10 flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
          >
            <Layers className="size-4" />
            {satelite ? "Mapa" : "Satélite"}
          </button>
        )}
      </div>
      <Legenda />
    </div>
  );
}
