"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState, useTransition } from "react";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapaMapLibre } from "maplibre-gl";
import type { FeatureCollection, MultiPolygon, Position } from "geojson";
import { CircleAlert, Loader2, MapPin, Save, Trash2 } from "lucide-react";
import type { ConfigMapa } from "@/lib/territorios/config";
import { conteudoDoPonto, COR_PONTO_TP } from "@/lib/tp/camada";
import { ROTULO_FERRAMENTA, type PontoTP, type TipoFerramenta } from "@/lib/tp/tipos";
import { excluirPonto, salvarPonto } from "../actions";

type Limite = { id: string; limite: MultiPolygon };

type Edicao = {
  id?: string;
  nome: string;
  observacoes: string;
  lon: number;
  lat: number;
  ferramentas: TipoFerramenta[];
};

const TODAS: TipoFerramenta[] = ["carrinho", "display", "mesa"];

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

/**
 * Pontos de testemunho público no mapa (azuis). Quem pode (superintendente de serviço, servo de territórios
 * e SGs): tocar num lugar vazio cria um ponto; tocar num ponto o altera; com um ponto aberto, tocar em outro
 * lugar o move. Os demais só veem.
 */
export function MapaPontos({
  config,
  pontos,
  limites,
  podeEditar,
}: {
  config: ConfigMapa;
  pontos: PontoTP[];
  limites: Limite[];
  podeEditar: boolean;
}) {
  const elemento = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaMapLibre | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falha, setFalha] = useState(false);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [trabalhando, iniciar] = useTransition();
  const edicaoRef = useRef(edicao);
  const pontosRef = useRef(pontos);
  const podeRef = useRef(podeEditar);
  const estilo = config.estilo;

  useEffect(() => {
    edicaoRef.current = edicao;
    pontosRef.current = pontos;
    podeRef.current = podeEditar;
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
        const vazio = {
          type: "FeatureCollection",
          features: [],
        } as FeatureCollection;
        m.addSource("limites", { type: "geojson", data: vazio });
        m.addLayer({
          id: "limites-borda",
          type: "line",
          source: "limites",
          paint: {
            "line-color": "#173D35",
            "line-width": 1.2,
            "line-opacity": 0.5,
          },
        });
        m.addSource("pontos", { type: "geojson", data: vazio });
        m.addLayer({
          id: "pontos-circulo",
          type: "circle",
          source: "pontos",
          paint: {
            "circle-radius": 9,
            "circle-color": COR_PONTO_TP,
            "circle-stroke-color": "#FFFFFF",
            "circle-stroke-width": 2.5,
          },
        });
        m.addSource("edicao", { type: "geojson", data: vazio });
        m.addLayer({
          id: "edicao-circulo",
          type: "circle",
          source: "edicao",
          paint: {
            "circle-radius": 13,
            "circle-color": COR_PONTO_TP,
            "circle-opacity": 0.25,
            "circle-stroke-color": COR_PONTO_TP,
            "circle-stroke-width": 2,
          },
        });
        m.on("click", (e) => {
          const tocado = m.queryRenderedFeatures(e.point, {
            layers: ["pontos-circulo"],
          })[0];
          const id = tocado?.properties?.id as string | undefined;
          if (!podeRef.current) {
            // Quem só vê: o ponto mostra que tipos de trabalho podem ser feitos nele.
            const p = id ? pontosRef.current.find((x) => x.id === id) : undefined;
            if (p) {
              new maplibregl.Popup({ maxWidth: "260px" })
                .setLngLat([p.lon, p.lat])
                .setDOMContent(conteudoDoPonto(p.nome, p.ferramentas, p.observacoes))
                .addTo(m);
            }
            return;
          }
          if (id) {
            const p = pontosRef.current.find((x) => x.id === id);
            if (p)
              setEdicao({
                id: p.id,
                nome: p.nome,
                observacoes: p.observacoes ?? "",
                lon: p.lon,
                lat: p.lat,
                ferramentas: p.ferramentas,
              });
            return;
          }
          const atual = edicaoRef.current;
          setEdicao(
            atual
              ? { ...atual, lon: e.lngLat.lng, lat: e.lngLat.lat }
              : {
                  nome: "",
                  observacoes: "",
                  lon: e.lngLat.lng,
                  lat: e.lngLat.lat,
                  ferramentas: TODAS,
                },
          );
        });
        m.on("mouseenter", "pontos-circulo", () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", "pontos-circulo", () => (m.getCanvas().style.cursor = ""));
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
  }, [estilo]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    (m.getSource("limites") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: limites.map((l) => ({
        type: "Feature",
        geometry: l.limite,
        properties: {},
      })),
    });
    (m.getSource("pontos") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: pontos.map((p) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        properties: { id: p.id },
      })),
    });
  }, [pronto, pontos, limites]);

  // Enquadra uma vez: os pontos ou, sem eles, os territórios.
  const enquadrado = useRef(false);
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m || enquadrado.current) return;
    const coords: Position[] = pontos.length
      ? pontos.map((p) => [p.lon, p.lat])
      : limites.flatMap((l) => (l.limite.coordinates as number[][][][]).flat(2) as Position[]);
    const c = caixa(coords);
    if (c) {
      m.fitBounds(c, { padding: 60, maxZoom: 17, duration: 0 });
      enquadrado.current = true;
    }
  }, [pronto, pontos, limites]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    (m.getSource("edicao") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: edicao
        ? [
            {
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: [edicao.lon, edicao.lat],
              },
              properties: {},
            },
          ]
        : [],
    });
  }, [pronto, edicao]);

  function salvar() {
    if (!edicao) return;
    setErro(null);
    iniciar(async () => {
      const r = await salvarPonto(edicao);
      if (r.ok) setEdicao(null);
      else setErro(r.mensagem);
    });
  }

  function excluir() {
    if (!edicao?.id || !confirm(`Excluir o ponto ${edicao.nome}? Os horários dele também saem.`)) return;
    setErro(null);
    iniciar(async () => {
      const r = await excluirPonto(edicao.id!);
      if (r.ok) setEdicao(null);
      else setErro(r.mensagem);
    });
  }

  return (
    <div className="space-y-4">
      <div className="relative h-[55vh] min-h-72 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 lg:h-[30rem]">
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
        {pronto && podeEditar && !edicao && (
          <p className="pointer-events-none absolute bottom-2 left-2 z-10 rounded-lg bg-white/90 px-2.5 py-1.5 text-xs text-slate-700 shadow">
            Toque no mapa para criar um ponto, ou num ponto azul para alterar.
          </p>
        )}
      </div>

      {edicao && podeEditar && (
        <div className="space-y-3 rounded-2xl border border-primaria-200 bg-white p-4">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <MapPin className="size-4" style={{ color: COR_PONTO_TP }} />
            {edicao.id ? "Alterar ponto" : "Novo ponto de testemunho público"}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="label">Nome do ponto</span>
              <input
                value={edicao.nome}
                onChange={(e) => setEdicao({ ...edicao, nome: e.target.value })}
                maxLength={60}
                className="input"
                placeholder="Ex.: Praça central"
              />
            </label>
            <label className="space-y-1">
              <span className="label">Observações (opcional)</span>
              <input
                value={edicao.observacoes}
                onChange={(e) => setEdicao({ ...edicao, observacoes: e.target.value })}
                maxLength={300}
                className="input"
              />
            </label>
          </div>
          <div className="space-y-1.5">
            <span className="label">Que trabalho pode ser feito neste ponto</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Tipos de trabalho do ponto">
              {TODAS.map((t) => {
                const marcado = edicao.ferramentas.includes(t);
                const { singular, icone: Icone } = ROTULO_FERRAMENTA[t];
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={marcado}
                    onClick={() =>
                      setEdicao({
                        ...edicao,
                        ferramentas: marcado ? edicao.ferramentas.filter((x) => x !== t) : [...edicao.ferramentas, t],
                      })
                    }
                    className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition ${
                      marcado
                        ? "border-primaria-600 bg-primaria-50 text-primaria-800"
                        : "border-slate-200 bg-white text-slate-600 hover:border-primaria-300"
                    }`}
                  >
                    <Icone className="size-4" />
                    {t === "mesa" ? "Mesa de publicações" : singular}
                  </button>
                );
              })}
            </div>
          </div>
          <p className="text-xs text-slate-500">Para mudar a posição, toque em outro lugar do mapa.</p>
          {erro && (
            <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
              <CircleAlert className="size-4 shrink-0" />
              {erro}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={salvar}
              disabled={trabalhando || edicao.nome.trim() === "" || edicao.ferramentas.length === 0}
              className="btn-primary"
            >
              {trabalhando ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Salvar ponto
            </button>
            {edicao.id && (
              <button type="button" onClick={excluir} disabled={trabalhando} className="btn-danger">
                <Trash2 className="size-4" />
                Excluir
              </button>
            )}
            <button type="button" onClick={() => setEdicao(null)} className="btn-secondary">
              Cancelar
            </button>
          </div>
        </div>
      )}

      <ul className="grid gap-2 sm:grid-cols-2">
        {pontos.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => {
                mapa.current?.flyTo({ center: [p.lon, p.lat], zoom: 17 });
                if (podeEditar)
                  setEdicao({
                    id: p.id,
                    nome: p.nome,
                    observacoes: p.observacoes ?? "",
                    lon: p.lon,
                    lat: p.lat,
                    ferramentas: p.ferramentas,
                  });
              }}
              className="flex w-full items-center gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-left text-sm shadow-sm transition border-2 border-transparent hover:border-primaria-300"
            >
              <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: COR_PONTO_TP }} aria-hidden />
              <span className="min-w-0">
                <span className="block font-medium text-slate-900">{p.nome}</span>
                <span className="block text-xs text-sky-800">
                  {p.ferramentas.map((t) => ROTULO_FERRAMENTA[t].singular).join(" · ")}
                </span>
                {p.observacoes && <span className="block truncate text-xs text-slate-500">{p.observacoes}</span>}
              </span>
            </button>
          </li>
        ))}
        {pontos.length === 0 && <li className="text-sm text-slate-500">Nenhum ponto cadastrado.</li>}
      </ul>
    </div>
  );
}
