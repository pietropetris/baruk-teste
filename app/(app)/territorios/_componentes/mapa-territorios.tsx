"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Map as MapaMapLibre, GeoJSONSource, LngLatBoundsLike } from "maplibre-gl";
import type { TerraDraw } from "terra-draw";
import type { Feature, FeatureCollection, Polygon, Position } from "geojson";
import { Layers, Loader2, MapPin, Pencil, Plus, Trash2, TriangleAlert, Undo2, X } from "lucide-react";
import type { ConfigMapa } from "@/lib/territorios/config";
import type { Candidata, FontesCasas } from "@/lib/territorios/importar";
import { compararNumero, formatarArea, type LimiteDesenhado, type Territorio } from "@/lib/territorios/tipos";
import { carregarImoveis, excluirTerritorio, salvarTerritorio, type Imovel, type TerritorioState } from "../actions";
import { FormCasa, PainelImportar, ResumoCasas } from "./casas";

// Mapa dos territórios: MapLibre mostra os limites salvos; o terra-draw
// desenha e edita o limite do território aberto. O banco valida e corrige o
// desenho (salvar_territorio, migração 028).

// lista: territórios; novo/editar: limite; casa: nova casa ou dados de uma;
// importar: busca de casas com prévia.
type Modo = "lista" | "novo" | "editar" | "casa" | "importar";

const VERMELHO = "#DC2626";

function colecaoCasas(imoveis: Imovel[], selecionada: string | null): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: imoveis.map((i) => ({
      type: "Feature",
      geometry: i.contorno,
      properties: { id: i.id, nao_visitar: i.nao_visitar, selecionada: i.id === selecionada },
    })),
  };
}

const VERDE = "#173D35";
const DOURADO = "#D8C39A";
const INICIAL = { status: "idle" } as TerritorioState;

/** Caixa [[oeste, sul], [leste, norte]] de uma lista de anéis. */
function caixa(coordenadas: Position[][][]): LngLatBoundsLike | null {
  let [o, s, l, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const poligono of coordenadas)
    for (const anel of poligono)
      for (const [x, y] of anel) {
        o = Math.min(o, x);
        s = Math.min(s, y);
        l = Math.max(l, x);
        n = Math.max(n, y);
      }
  return Number.isFinite(o) ? [[o, s], [l, n]] : null;
}

function colecao(territorios: Territorio[], selecionado: string | null, oculto: string | null): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: territorios
      .filter((t) => t.id !== oculto)
      .map((t) => ({
        type: "Feature",
        id: t.id,
        geometry: t.limite,
        properties: { id: t.id, numero: t.numero, selecionado: t.id === selecionado, rural: t.tipo === "rural" },
      })),
  };
}

/** Localização da congregação (migração 029). */
export type LocalCongregacao = {
  nome: string;
  lat: number;
  lon: number;
  /** [oeste, sul, leste, norte] */
  caixa: number[] | null;
};

export function MapaTerritorios({
  territorios,
  config,
  local,
  fontes,
  casasPorTerritorio,
}: {
  territorios: Territorio[];
  config: ConfigMapa;
  local: LocalCongregacao | null;
  fontes: FontesCasas;
  casasPorTerritorio: Record<string, number>;
}) {
  const ordenados = useMemo(() => [...territorios].sort((a, b) => compararNumero(a.numero, b.numero)), [territorios]);
  const elemento = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaMapLibre | null>(null);
  const desenho = useRef<TerraDraw | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falhaMapa, setFalhaMapa] = useState(false);
  const [satelite, setSatelite] = useState(false);

  const [modo, setModo] = useState<Modo>("lista");
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<LimiteDesenhado | null>(null);
  const [desenhando, setDesenhando] = useState(false);
  // Casas do território selecionado (migração 030).
  const [imoveis, setImoveis] = useState<Imovel[]>([]);
  const [carregandoCasas, setCarregandoCasas] = useState(false);
  const [erroCasas, setErroCasas] = useState<string | null>(null);
  const [versaoCasas, setVersaoCasas] = useState(0);
  const [casaSelecionada, setCasaSelecionada] = useState<string | null>(null);
  const [casaRascunho, setCasaRascunho] = useState<Polygon | null>(null);
  const [tipoDesenho, setTipoDesenho] = useState<"rectangle" | "angled-rectangle">("rectangle");
  const [previa, setPrevia] = useState<Candidata[] | null>(null);
  const modoRef = useRef(modo);
  useEffect(() => {
    modoRef.current = modo;
  }, [modo]);

  const atual = ordenados.find((t) => t.id === selecionado) ?? null;
  // Valores simples: o objeto config muda a cada refresh() e recriaria o mapa.
  const estilo = config.estilo;
  const sateliteUrl = config.satelite?.url ?? null;
  const sateliteAtribuicao = config.satelite?.atribuicao ?? "";

  // Cria o mapa e o desenho uma vez (bibliotecas só no navegador).
  useEffect(() => {
    let cancelado = false;
    (async () => {
      const [maplibregl, td, { TerraDrawMapLibreGLAdapter }] = await Promise.all([
        import("maplibre-gl"),
        import("terra-draw"),
        import("terra-draw-maplibre-gl-adapter"),
      ]);
      if (cancelado || !elemento.current) return;
      // Worker servido de public/ (scripts/maplibre/copiar-worker.mjs).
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
        if (!m.isStyleLoaded()) setFalhaMapa(true);
        console.error("Erro no mapa:", e.error?.message);
      });

      m.on("load", () => {
        if (cancelado) return;
        // Satélite (opcional) abaixo dos rótulos do mapa base.
        if (sateliteUrl) {
          const primeiroRotulo = m.getStyle().layers.find((c) => c.type === "symbol")?.id;
          m.addSource("satelite", {
            type: "raster",
            tiles: [sateliteUrl],
            tileSize: 256,
            attribution: sateliteAtribuicao,
          });
          m.addLayer(
            { id: "satelite", type: "raster", source: "satelite", layout: { visibility: "none" } },
            primeiroRotulo,
          );
        }

        m.addSource("territorios", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({
          id: "territorios-fundo",
          type: "fill",
          source: "territorios",
          paint: {
            "fill-color": ["case", ["get", "selecionado"], DOURADO, VERDE],
            "fill-opacity": ["case", ["get", "selecionado"], 0.35, ["get", "rural"], 0.08, 0.15],
          },
        });
        m.addLayer({
          id: "territorios-borda",
          type: "line",
          source: "territorios",
          paint: {
            "line-color": VERDE,
            "line-width": ["case", ["get", "selecionado"], 3, 1.5],
            "line-dasharray": ["case", ["get", "rural"], ["literal", [3, 2]], ["literal", [1, 0]]],
          },
        });
        m.addSource("casas", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({
          id: "casas-fundo",
          type: "fill",
          source: "casas",
          paint: {
            "fill-color": ["case", ["get", "nao_visitar"], VERMELHO, ["get", "selecionada"], "#FFFFFF", DOURADO],
            "fill-opacity": ["case", ["get", "selecionada"], 0.8, 0.55],
          },
        });
        m.addLayer({
          id: "casas-borda",
          type: "line",
          source: "casas",
          paint: {
            "line-color": ["case", ["get", "nao_visitar"], VERMELHO, VERDE],
            "line-width": ["case", ["get", "selecionada"], 2.5, 1],
          },
        });
        m.addSource("previa", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({
          id: "previa-borda",
          type: "line",
          source: "previa",
          paint: { "line-color": "#0EA5E9", "line-width": 1.5, "line-dasharray": [2, 1] },
        });

        // O estilo pode não ter fontes: sem rótulo, o resto continua.
        if (m.getStyle().glyphs) {
          m.addLayer({
            id: "territorios-numero",
            type: "symbol",
            source: "territorios",
            layout: { "text-field": ["get", "numero"], "text-size": 14, "text-font": ["Noto Sans Bold"] },
            paint: { "text-color": VERDE, "text-halo-color": "#FFFFFF", "text-halo-width": 2 },
          });
        }

        m.on("click", "casas-fundo", (e) => {
          if (modoRef.current !== "lista" && modoRef.current !== "casa") return;
          if (desenho.current?.getMode() !== "static") return;
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (!id) return;
          setCasaRascunho(null);
          setCasaSelecionada(id);
          setModo("casa");
        });
        m.on("click", "territorios-fundo", (e) => {
          if (modoRef.current !== "lista") return;
          // Toque numa casa: fica com a casa (acima).
          if (m.queryRenderedFeatures(e.point, { layers: ["casas-fundo"] }).length) return;
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (id) setSelecionado(id);
        });
        m.on("mouseenter", "territorios-fundo", () => {
          if (modoRef.current === "lista") m.getCanvas().style.cursor = "pointer";
        });
        m.on("mouseleave", "territorios-fundo", () => {
          m.getCanvas().style.cursor = "";
        });

        const d = new td.TerraDraw({
          adapter: new TerraDrawMapLibreGLAdapter({ map: m }),
          modes: [
            new td.TerraDrawPolygonMode({
              styles: {
                fillColor: DOURADO,
                fillOpacity: 0.35,
                outlineColor: VERDE,
                outlineWidth: 3,
                closingPointColor: VERDE,
                closingPointOutlineColor: "#FFFFFF",
              },
            }),
            new td.TerraDrawRectangleMode({
              styles: { fillColor: DOURADO, fillOpacity: 0.6, outlineColor: VERDE, outlineWidth: 2 },
            }),
            new td.TerraDrawAngledRectangleMode({
              styles: { fillColor: DOURADO, fillOpacity: 0.6, outlineColor: VERDE, outlineWidth: 2 },
            }),
            new td.TerraDrawSelectMode({
              flags: {
                polygon: {
                  feature: { draggable: false, coordinates: { midpoints: true, draggable: true, deletable: true } },
                },
              },
              styles: {
                selectedPolygonColor: DOURADO,
                selectedPolygonFillOpacity: 0.35,
                selectedPolygonOutlineColor: VERDE,
                selectedPolygonOutlineWidth: 3,
                selectionPointColor: VERDE,
                selectionPointOutlineColor: "#FFFFFF",
                midPointColor: DOURADO,
                midPointOutlineColor: VERDE,
              },
            }),
          ],
        });
        d.start();
        // Polígono terminado: passa a editar os vértices.
        d.on("finish", (id, contexto) => {
          // Casa (retângulo): guarda o desenho e apaga o anterior.
          if (contexto.mode === "rectangle" || contexto.mode === "angled-rectangle") {
            const f = d.getSnapshotFeature(id);
            if (f?.geometry.type === "Polygon") setCasaRascunho(f.geometry as Polygon);
            setDesenhando(false);
            const outras = d.getSnapshot().filter((x) => x.id !== id).map((x) => x.id!);
            if (outras.length) d.removeFeatures(outras);
            return;
          }
          if (contexto.mode !== "polygon") return;
          const f = d.getSnapshotFeature(id);
          if (f?.geometry.type === "Polygon") setRascunho(f.geometry as Polygon);
          setDesenhando(false);
          d.setMode("select");
          d.selectFeature(id);
        });
        // Vértice movido, inserido ou apagado.
        d.on("change", () => {
          if (modoRef.current === "casa") return;
          const f = d
            .getSnapshot()
            .find((x) => x.geometry.type === "Polygon" && !x.properties.currentlyDrawing);
          if (f) setRascunho(f.geometry as Polygon);
        });
        desenho.current = d;
        setPronto(true);
      });
    })().catch((e) => {
      console.error("Erro ao abrir o mapa:", e);
      setFalhaMapa(true);
    });

    return () => {
      cancelado = true;
      desenho.current?.stop();
      desenho.current = null;
      mapa.current?.remove();
      mapa.current = null;
    };
  }, [estilo, sateliteUrl, sateliteAtribuicao]);

  // Territórios salvos no mapa (o que está sendo editado fica só no desenho).
  useEffect(() => {
    if (!pronto) return;
    const fonte = mapa.current?.getSource("territorios") as GeoJSONSource | undefined;
    fonte?.setData(colecao(ordenados, selecionado, modo === "editar" ? selecionado : null));
  }, [pronto, ordenados, selecionado, modo]);

  // Casas do território selecionado: carrega ao trocar e depois de salvar.
  useEffect(() => {
    if (!selecionado) return;
    let ativo = true;
    (async () => {
      setCarregandoCasas(true);
      setErroCasas(null);
      const r = await carregarImoveis(selecionado);
      if (!ativo) return;
      setCarregandoCasas(false);
      if (r.erro) setErroCasas(r.erro);
      setImoveis(r.imoveis ?? []);
    })();
    return () => {
      ativo = false;
    };
  }, [selecionado, versaoCasas]);

  const casasVisiveis = useMemo(() => (selecionado ? imoveis : []), [selecionado, imoveis]);
  useEffect(() => {
    if (!pronto) return;
    const fonte = mapa.current?.getSource("casas") as GeoJSONSource | undefined;
    fonte?.setData(colecaoCasas(casasVisiveis, casaSelecionada));
  }, [pronto, casasVisiveis, casaSelecionada]);

  useEffect(() => {
    if (!pronto) return;
    const fonte = mapa.current?.getSource("previa") as GeoJSONSource | undefined;
    fonte?.setData({
      type: "FeatureCollection",
      features: (previa ?? []).map((c) => ({ type: "Feature", geometry: c.contorno, properties: {} })),
    });
  }, [pronto, previa]);

  const casaAtual = imoveis.find((i) => i.id === casaSelecionada) ?? null;

  function novaCasa(tipo: "rectangle" | "angled-rectangle" = tipoDesenho) {
    const d = desenho.current;
    if (!d) return;
    d.clear();
    d.setMode(tipo);
    setTipoDesenho(tipo);
    setAvisoVisivel(false);
    setCasaSelecionada(null);
    setCasaRascunho(null);
    setDesenhando(true);
    setModo("casa");
  }

  function fecharCasa() {
    limparDesenho();
    setCasaRascunho(null);
    setCasaSelecionada(null);
    setDesenhando(false);
    setModo("lista");
  }

  function irParaLocal(animar = true) {
    const m = mapa.current;
    if (!m || !local) return;
    const [o, s, l, n] = local.caixa ?? [];
    if (local.caixa) m.fitBounds([[o, s], [l, n]], { padding: 20, duration: animar ? 800 : 0 });
    else m.jumpTo({ center: [local.lon, local.lat], zoom: 13 });
  }

  // Na primeira carga, enquadra todos os territórios; sem nenhum, o município.
  const enquadrado = useRef(false);
  useEffect(() => {
    if (!pronto || enquadrado.current) return;
    enquadrado.current = true;
    const limites = ordenados.length ? caixa(ordenados.flatMap((t) => t.limite.coordinates)) : null;
    if (limites) mapa.current?.fitBounds(limites, { padding: 40, duration: 0 });
    else irParaLocal(false);
    // irParaLocal só lê props; roda uma vez quando o mapa fica pronto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pronto, ordenados]);

  useEffect(() => {
    if (!pronto || !sateliteUrl) return;
    mapa.current?.setLayoutProperty("satelite", "visibility", satelite ? "visible" : "none");
    // Sobre a foto, contorno e número claros (o verde some no fundo escuro).
    const m = mapa.current;
    if (!m) return;
    m.setPaintProperty("territorios-borda", "line-color", satelite ? "#FFFFFF" : VERDE);
    if (m.getLayer("territorios-numero")) {
      m.setPaintProperty("territorios-numero", "text-color", satelite ? "#FFFFFF" : VERDE);
      m.setPaintProperty("territorios-numero", "text-halo-color", satelite ? VERDE : "#FFFFFF");
    }
  }, [pronto, satelite, sateliteUrl]);

  function irPara(t: Territorio) {
    const limites = caixa(t.limite.coordinates);
    if (limites) mapa.current?.fitBounds(limites, { padding: 60, maxZoom: 18 });
  }

  function selecionar(t: Territorio) {
    setAvisoVisivel(false);
    setCasaSelecionada(null);
    setSelecionado(t.id);
    irPara(t);
  }

  function limparDesenho() {
    const d = desenho.current;
    if (!d) return;
    d.setMode("static");
    d.clear();
  }

  function desenharDoZero() {
    const d = desenho.current;
    if (!d) return;
    d.clear();
    d.setMode("polygon");
    setRascunho(null);
    setDesenhando(true);
  }

  function novo() {
    setAvisoVisivel(false);
    setSelecionado(null);
    setModo("novo");
    desenharDoZero();
  }

  function editar(t: Territorio) {
    const d = desenho.current;
    if (!d) return;
    setAvisoVisivel(false);
    setModo("editar");
    setRascunho(t.limite);
    d.clear();
    // O desenho edita um polígono só; limite com várias partes é redesenhado.
    if (t.limite.coordinates.length === 1) {
      const id = crypto.randomUUID();
      const f: Feature<Polygon> & { id: string } = {
        id,
        type: "Feature",
        geometry: { type: "Polygon", coordinates: t.limite.coordinates[0] },
        properties: { mode: "polygon" },
      };
      d.addFeatures([f as Parameters<TerraDraw["addFeatures"]>[0][number]]);
      d.setMode("select");
      d.selectFeature(id);
    }
    irPara(t);
  }

  function cancelar() {
    limparDesenho();
    setRascunho(null);
    setDesenhando(false);
    setModo("lista");
  }

  // Depois de salvar, volta à lista com o território selecionado.
  const [estado, acao, salvando] = useActionState(async (anterior: TerritorioState, dados: FormData) => {
    const r = await salvarTerritorio(anterior, dados);
    if (r.status === "sucesso") {
      limparDesenho();
      setRascunho(null);
      setModo("lista");
      if (r.id) setSelecionado(r.id);
    }
    return r;
  }, INICIAL);

  // O aviso de "salvo" some ao mexer em outra coisa.
  const [avisoVisivel, setAvisoVisivel] = useState(false);
  useEffect(() => {
    if (estado.status === "sucesso") setAvisoVisivel(true);
  }, [estado]);

  const [excluindo, iniciarExclusao] = useTransition();
  const [erroExclusao, setErroExclusao] = useState<string | null>(null);
  function excluir(t: Territorio) {
    const casas = casasPorTerritorio[t.id] ?? 0;
    const aviso = casas ? ` As ${casas} casas dele também serão excluídas.` : "";
    if (!confirm(`Excluir o território ${t.numero}?${aviso} Isso não pode ser desfeito.`)) return;
    setErroExclusao(null);
    setAvisoVisivel(false);
    iniciarExclusao(async () => {
      const r = await excluirTerritorio(t.id);
      if (r.erro) setErroExclusao(r.erro);
      else setSelecionado(null);
    });
  }

  const valores =
    estado.status === "erro" && estado.valores
      ? estado.valores
      : modo === "editar" && atual
        ? { numero: atual.numero, nome: atual.nome ?? "", tipo: atual.tipo, observacoes: atual.observacoes ?? "" }
        : { numero: "", nome: "", tipo: "urbano", observacoes: "" };

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_18rem] lg:grid-cols-[1fr_22rem]">
      <div className="relative h-[60vh] min-h-80 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 md:h-[calc(100dvh-12rem)] md:min-h-[28rem] lg:h-[calc(100dvh-8.5rem)]">
        {/* h-full, não absolute: o CSS do MapLibre põe position: relative no container. */}
        <div ref={elemento} className="h-full w-full" />
        {!pronto && !falhaMapa && (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">
            <Loader2 className="mr-2 size-4 animate-spin" /> Abrindo o mapa…
          </div>
        )}
        {falhaMapa && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-red-600">
            Não foi possível abrir o mapa. Confira a internet e o endereço do estilo (MAPA_ESTILO_URL).
          </div>
        )}
        {config.satelite && pronto && (
          <button
            type="button"
            onClick={() => setSatelite((s) => !s)}
            className="absolute top-2 left-2 z-10 flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
          >
            <Layers className="size-4" />
            {satelite ? "Mapa" : "Satélite"}
          </button>
        )}
        {desenhando && (
          <p className="absolute inset-x-2 top-12 mr-12 rounded-lg bg-white/95 px-3 py-2 text-xs text-slate-700 shadow">
            {modo === "casa"
              ? tipoDesenho === "rectangle"
                ? "Toque num canto da casa e depois no canto oposto."
                : "Toque em dois cantos da frente da casa e depois no fundo dela."
              : "Toque nos cantos do território, um por um. Para fechar, toque de novo no primeiro ponto."}
          </p>
        )}
      </div>

      {/* A partir do tablet, a lista rola sozinha e o mapa fica parado. */}
      <div className="space-y-4 md:max-h-[calc(100dvh-12rem)] md:overflow-y-auto lg:max-h-[calc(100dvh-8.5rem)]">
        {modo === "casa" && atual ? (
          <FormCasa
            territorio={atual.id}
            casa={casaAtual}
            contorno={casaRascunho}
            desenhando={desenhando}
            tipoDesenho={tipoDesenho}
            onTipoDesenho={(t) => novaCasa(t)}
            onCancelar={fecharCasa}
            onSalvo={() => {
              fecharCasa();
              setVersaoCasas((v) => v + 1);
            }}
            onExcluida={() => {
              fecharCasa();
              setVersaoCasas((v) => v + 1);
            }}
          />
        ) : modo === "importar" && atual ? (
          <PainelImportar
            territorio={atual}
            fontes={fontes}
            onPrevia={setPrevia}
            onFechar={(importou) => {
              setModo("lista");
              if (importou) setVersaoCasas((v) => v + 1);
            }}
          />
        ) : modo === "lista" ? (
          <>
            <button type="button" onClick={novo} disabled={!pronto} className="btn-primary w-full">
              <Plus className="size-4" /> Novo território
            </button>

            {local ? (
              <button
                type="button"
                onClick={() => irParaLocal()}
                disabled={!pronto}
                className="flex w-full items-center gap-1.5 text-left text-sm text-primaria-700 hover:underline disabled:opacity-60"
              >
                <MapPin className="size-4 shrink-0" />
                <span className="truncate">Ir para {local.nome}</span>
              </button>
            ) : (
              <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                <MapPin className="mt-0.5 size-4 shrink-0" />
                Sem localização da congregação: o coordenador a define em Administração, e o mapa passa a abrir
                no município.
              </p>
            )}

            {estado.status === "sucesso" && avisoVisivel && (
              <div className="space-y-2">
                <p className="text-sm text-primaria-700">{estado.mensagem}</p>
                {estado.sobrepostos && estado.sobrepostos.length > 0 && (
                  <p className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                    <TriangleAlert className="size-4 shrink-0" />
                    Este território se sobrepõe {estado.sobrepostos.length === 1 ? "ao" : "aos"}{" "}
                    {estado.sobrepostos.join(", ")}.
                  </p>
                )}
              </div>
            )}

            {atual && (
              <div className="card space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      Território {atual.numero}
                      {atual.nome && <span className="font-normal text-slate-500"> · {atual.nome}</span>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {atual.tipo === "rural" ? "Rural" : "Urbano"} · {formatarArea(atual.area_m2)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelecionado(null)}
                    className="rounded p-1 text-slate-400 hover:text-slate-600"
                    aria-label="Fechar"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                {atual.observacoes && <p className="whitespace-pre-line text-sm text-slate-600">{atual.observacoes}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={() => editar(atual)} className="btn-secondary flex-1">
                    <Pencil className="size-4" /> Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => excluir(atual)}
                    disabled={excluindo}
                    className="btn-danger"
                    aria-label="Excluir território"
                  >
                    {excluindo ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                  </button>
                </div>
                {erroExclusao && <p className="text-sm text-red-600">{erroExclusao}</p>}
                <ResumoCasas
                  imoveis={imoveis}
                  carregando={carregandoCasas}
                  erro={erroCasas}
                  onAdicionar={() => novaCasa()}
                  onImportar={() => {
                    setAvisoVisivel(false);
                    setModo("importar");
                  }}
                />
              </div>
            )}

            <div className="card divide-y divide-slate-100">
              {ordenados.length === 0 ? (
                <p className="p-4 text-sm text-slate-500">
                  Nenhum território ainda. Toque em “Novo território” e desenhe o limite no mapa.
                </p>
              ) : (
                ordenados.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selecionar(t)}
                    className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-sm hover:bg-slate-50 ${
                      t.id === selecionado ? "bg-primaria-50" : ""
                    }`}
                  >
                    <span className="min-w-0 truncate">
                      <span className="label">{t.numero}</span>
                      {t.nome && <span className="text-slate-500"> · {t.nome}</span>}
                    </span>
                    <span className="shrink-0 text-xs text-slate-400">
                      {casasPorTerritorio[t.id] ? `${casasPorTerritorio[t.id]} casas · ` : ""}
                      {formatarArea(t.area_m2)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </>
        ) : (
          <form action={acao} key={`${modo}-${selecionado ?? "novo"}`} className="card space-y-4 p-4">
            <h2 className="font-semibold">{modo === "novo" ? "Novo território" : `Editar território ${atual?.numero ?? ""}`}</h2>
            <input type="hidden" name="id" value={modo === "editar" ? (selecionado ?? "") : ""} />
            <input type="hidden" name="limite" value={rascunho ? JSON.stringify(rascunho) : ""} />

            <div className="grid grid-cols-[6rem_1fr] gap-3">
              <label className="space-y-1 text-sm">
                <span className="label">Número</span>
                <input name="numero" required maxLength={20} defaultValue={valores.numero} className="input" />
              </label>
              <label className="space-y-1 text-sm">
                <span className="label">Nome (opcional)</span>
                <input name="nome" maxLength={120} defaultValue={valores.nome} className="input" />
              </label>
            </div>

            <label className="block space-y-1 text-sm">
              <span className="label">Tipo</span>
              <select name="tipo" defaultValue={valores.tipo} className="input">
                <option value="urbano">Urbano</option>
                <option value="rural">Rural</option>
              </select>
            </label>

            <label className="block space-y-1 text-sm">
              <span className="label">Observações</span>
              <textarea
                name="observacoes"
                rows={3}
                maxLength={2000}
                defaultValue={valores.observacoes}
                className="input"
              />
            </label>

            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              {desenhando
                ? "Desenhe o limite no mapa."
                : rascunho
                  ? modo === "editar" && atual && atual.limite.coordinates.length > 1
                    ? "Este limite tem várias partes. Para mudá-lo, desenhe de novo."
                    : "Arraste os pontos para ajustar; toque entre dois pontos para criar outro."
                  : "Desenhe o limite no mapa."}
              {!desenhando && (
                <button type="button" onClick={desenharDoZero} className="mt-2 flex items-center gap-1 font-medium text-primaria-700">
                  <Undo2 className="size-3.5" /> Desenhar de novo
                </button>
              )}
            </div>

            {estado.status === "erro" && <p className="text-sm text-red-600">{estado.mensagem}</p>}

            <div className="flex gap-2">
              <button type="button" onClick={cancelar} className="btn-secondary flex-1">
                Cancelar
              </button>
              <button type="submit" disabled={!rascunho || salvando} className="btn-primary flex-1">
                {salvando && <Loader2 className="size-4 animate-spin" />}
                Salvar
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
