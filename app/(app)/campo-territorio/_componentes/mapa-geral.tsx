"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapaMapLibre, Marker } from "maplibre-gl";
import type { FeatureCollection, MultiPolygon, Position } from "geojson";
import { Building2, Ellipsis, Layers, Loader2, MapPin } from "lucide-react";
import { mostrarConstrucoesDoMapa } from "@/lib/territorios/camadas";
import { COR_PONTO_TP, criarCamadaPontosTP, mostrarPontosTP, preencherPontosTP } from "@/lib/tp/camada";
import type { PontoTP } from "@/lib/tp/tipos";
import type { ConfigMapa } from "@/lib/territorios/config";
import type { LimiteTerritorio } from "../actions";

// Mapa geral de "Usar em campo" (Territórios): todos os territórios só com o contorno e um preenchimento suaves,
// sem nenhum selecionado. Tocar num território (ou no número dele) o seleciona.

const VERDE = "#173D35";
const SEM_PONTOS: PontoTP[] = [];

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
  return Number.isFinite(o)
    ? [
        [o, s],
        [l, n],
      ]
    : null;
}

export function MapaGeral({
  config,
  territorios,
  onSelecionar,
  pontosTp = SEM_PONTOS,
}: {
  config: ConfigMapa;
  territorios: LimiteTerritorio[];
  onSelecionar: (id: string) => void;
  /** Pontos de testemunho público (azuis), com botão para esconder. */
  pontosTp?: PontoTP[];
}) {
  const elemento = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaMapLibre | null>(null);
  const marcadores = useRef<Marker[]>([]);
  const selecionarRef = useRef(onSelecionar);
  const [pronto, setPronto] = useState(false);
  const [falha, setFalha] = useState(false);
  const [satelite, setSatelite] = useState(false);
  const [construcoes, setConstrucoes] = useState(true);
  const [opcoesAbertas, setOpcoesAbertas] = useState(true);
  const [pontosVisiveis, setPontosVisiveis] = useState(true);
  const estilo = config.estilo;
  const sateliteUrl = config.satelite?.url ?? null;
  const sateliteAtribuicao = config.satelite?.atribuicao ?? "";

  useEffect(() => {
    selecionarRef.current = onSelecionar;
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
      m.addControl(
        new maplibregl.GeolocateControl({
          positionOptions: { enableHighAccuracy: true },
        }),
        "top-right",
      );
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
        m.addSource("territorios", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: [],
          } as FeatureCollection,
        });
        m.addLayer({
          id: "territorios-fundo",
          type: "fill",
          source: "territorios",
          paint: { "fill-color": VERDE, "fill-opacity": 0.1 },
        });
        m.addLayer({
          id: "territorios-borda",
          type: "line",
          source: "territorios",
          paint: {
            "line-color": VERDE,
            "line-width": 1.5,
            "line-opacity": 0.65,
          },
        });
        m.on("click", "territorios-fundo", (e) => {
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (id) selecionarRef.current(id);
        });
        m.on("mouseenter", "territorios-fundo", () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", "territorios-fundo", () => (m.getCanvas().style.cursor = ""));
        criarCamadaPontosTP(m);
        setPronto(true);
      });
    })().catch((e) => {
      console.error("Erro ao abrir o mapa:", e);
      setFalha(true);
    });
    return () => {
      cancelado = true;
      for (const x of marcadores.current) x.remove();
      marcadores.current = [];
      mapa.current?.remove();
      mapa.current = null;
      setPronto(false);
    };
  }, [estilo, sateliteUrl, sateliteAtribuicao]);

  // Contornos e os números (no centro da caixa de cada território).
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    (m.getSource("territorios") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: territorios.map((t) => ({
        type: "Feature",
        geometry: t.limite,
        properties: { id: t.id },
      })),
    });
    (async () => {
      const maplibregl = await import("maplibre-gl");
      if (mapa.current !== m) return;
      for (const x of marcadores.current) x.remove();
      marcadores.current = territorios.flatMap((t) => {
        const c = caixa((t.limite as MultiPolygon).coordinates) as [[number, number], [number, number]] | null;
        if (!c) return [];
        const botao = document.createElement("button");
        botao.type = "button";
        botao.textContent = t.numero;
        botao.title = t.nome ? `Território ${t.numero} · ${t.nome}` : `Território ${t.numero}`;
        botao.className =
          "rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-[#173D35] shadow ring-1 ring-[#173D35]/30";
        botao.addEventListener("click", (ev) => {
          ev.stopPropagation();
          selecionarRef.current(t.id);
        });
        return [
          new maplibregl.Marker({ element: botao })
            .setLngLat([(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2])
            .addTo(m),
        ];
      });
    })();
    const limites = caixa(territorios.flatMap((t) => (t.limite as MultiPolygon).coordinates));
    if (limites) m.fitBounds(limites, { padding: 40, maxZoom: 17, duration: 0 });
  }, [pronto, territorios]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m || !sateliteUrl) return;
    m.setLayoutProperty("satelite", "visibility", satelite ? "visible" : "none");
    m.setPaintProperty("territorios-borda", "line-color", satelite ? "#FFFFFF" : VERDE);
  }, [pronto, satelite, sateliteUrl]);

  // Pontos de testemunho público (azuis); o botão esconde, se ficarem perto de alguma casa.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    preencherPontosTP(m, pontosTp);
    mostrarPontosTP(m, pontosVisiveis);
  }, [pronto, pontosTp, pontosVisiveis]);

  useEffect(() => {
    const m = mapa.current;
    if (pronto && m) mostrarConstrucoesDoMapa(m, construcoes);
  }, [pronto, construcoes]);

  return (
    <div className="relative h-[60vh] min-h-72 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 lg:h-[30rem]">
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
        <div className="absolute top-2 left-2 z-10 flex max-w-[calc(100%-4rem)] flex-wrap items-start gap-2">
          <button
            type="button"
            onClick={() => setOpcoesAbertas((a) => !a)}
            aria-expanded={opcoesAbertas}
            aria-label={opcoesAbertas ? "Ocultar opções do mapa" : "Mostrar opções do mapa"}
            title={opcoesAbertas ? "Ocultar opções do mapa" : "Mostrar opções do mapa"}
            className="flex items-center rounded-lg bg-white px-2 py-1.5 text-slate-700 shadow"
          >
            <Ellipsis className="size-4" />
          </button>
          {opcoesAbertas && (
            <>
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
                {construcoes ? "Ocultar prédios" : "Exibir prédios"}
              </button>
              {pontosTp.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPontosVisiveis((v) => !v)}
                  aria-pressed={!pontosVisiveis}
                  className="flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
                >
                  <MapPin className="size-4" style={{ color: COR_PONTO_TP }} />
                  {pontosVisiveis ? "Ocultar pontos de TP" : "Exibir pontos de TP"}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
