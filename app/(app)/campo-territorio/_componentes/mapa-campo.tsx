"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapaMapLibre } from "maplibre-gl";
import type { FeatureCollection, MultiPolygon, Position } from "geojson";
import { Building2, Ellipsis, Home, Layers, Loader2, MapPin, SquareDashed } from "lucide-react";
import { mostrarConstrucoesDoMapa } from "@/lib/territorios/camadas";
import { COR_PONTO_TP, criarCamadaPontosTP, mostrarPontosTP, preencherPontosTP } from "@/lib/tp/camada";
import type { PontoTP } from "@/lib/tp/tipos";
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

const SEM_QUADRAS: string[] = [];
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

function colecaoCasas(
  casas: CasaCampo[],
  estados: Record<string, CasaCampo["estado"]>,
  dentro: (c: CasaCampo) => boolean,
): FeatureCollection {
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
          filhas.length > 0
            ? resolvidas === filhas.length
              ? "feito"
              : resolvidas > 0
                ? "parcial"
                : ""
            : (estados[c.id] ?? "");
        return {
          type: "Feature" as const,
          geometry: c.contorno,
          properties: {
            id: c.id,
            estado,
            nao_visitar: c.nao_visitar,
            tipo: c.tipo,
            dentro: dentro(c),
          },
        };
      }),
  };
}

function colecaoCondominios(casas: CasaCampo[]): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: casas
      .filter((c) => c.tipo === "condominio")
      .map((c) => ({
        type: "Feature" as const,
        geometry: c.contorno,
        properties: { id: c.id, nao_visitar: c.nao_visitar },
      })),
  };
}

export function MapaCampo({
  config,
  territorio,
  divisaoId,
  estados,
  onTocar,
  quadrasFeitas = SEM_QUADRAS,
  onQuadra,
  descreverQuadra,
  leitura = false,
  pontosTp = SEM_PONTOS,
}: {
  config: ConfigMapa;
  territorio: TerritorioCampo;
  /** Quadra/parte em trabalho; nulo = o território inteiro. */
  divisaoId: string | null;
  estados: Record<string, CasaCampo["estado"]>;
  onTocar: (casa: CasaCampo) => void;
  /** Quadras já dadas como feitas (ficam em verde-claro). */
  quadrasFeitas?: string[];
  /** Com isto, tocar numa quadra (fora das casas) abre o aviso "Marcar quadra como feita". Sem isto (capitão), nada. */
  onQuadra?: (divisaoId: string) => void;
  /** Texto do aviso: nome da quadra e o que está feito e pendente nela. */
  descreverQuadra?: (divisaoId: string) => {
    nome: string;
    feitas: number;
    naoEncontradas: number;
    pendentes: number;
    feita: boolean;
  };
  /** Visão só de leitura (todos os publicadores): botões Ocultar prédios, Ocultar casas e Apenas quadras. */
  leitura?: boolean;
  /** Pontos de testemunho público (azuis), com botão para esconder. */
  pontosTp?: PontoTP[];
}) {
  const elemento = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaMapLibre | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falha, setFalha] = useState(false);
  const [satelite, setSatelite] = useState(false);
  const [construcoes, setConstrucoes] = useState(true);
  const [casasVisiveis, setCasasVisiveis] = useState(true);
  const [opcoesAbertas, setOpcoesAbertas] = useState(true);
  const [pontosVisiveis, setPontosVisiveis] = useState(true);
  const [apenasQuadras, setApenasQuadras] = useState(false);
  const tocarRef = useRef(onTocar);
  const casasRef = useRef(territorio.casas);
  const escopoRef = useRef(divisaoId);
  const quadraRef = useRef(onQuadra);
  const descreverRef = useRef(descreverQuadra);
  const estilo = config.estilo;
  const sateliteUrl = config.satelite?.url ?? null;
  const sateliteAtribuicao = config.satelite?.atribuicao ?? "";

  useEffect(() => {
    tocarRef.current = onTocar;
    casasRef.current = territorio.casas;
    escopoRef.current = divisaoId;
    quadraRef.current = onQuadra;
    descreverRef.current = descreverQuadra;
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
        const vazio = {
          type: "FeatureCollection",
          features: [],
        } as FeatureCollection;
        m.addSource("limite", { type: "geojson", data: vazio });
        m.addLayer({
          id: "limite-borda",
          type: "line",
          source: "limite",
          paint: { "line-color": VERDE, "line-width": 3 },
        });
        m.addSource("divisoes", { type: "geojson", data: vazio });
        m.addLayer({
          id: "divisoes-fundo",
          type: "fill",
          source: "divisoes",
          paint: {
            "fill-color": ["case", ["get", "feita"], VERDE_FEITO, DOURADO],
            "fill-opacity": ["case", ["get", "feita"], 0.18, ["get", "ativa"], 0.2, 0.03],
          },
        });
        m.addLayer({
          id: "divisoes-borda",
          type: "line",
          source: "divisoes",
          paint: {
            "line-color": VERDE,
            "line-width": ["case", ["get", "ativa"], 3, 1.5],
            "line-offset": -1,
            "line-dasharray": [4, 2],
          },
        });
        m.addSource("condominios", { type: "geojson", data: vazio });
        m.addLayer({
          id: "condominios-borda",
          type: "line",
          source: "condominios",
          paint: {
            "line-color": ["case", ["get", "nao_visitar"], VERMELHO, VERDE_AGUA],
            "line-width": 2,
          },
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
        // Um toque: se acerta uma casa, marca a casa; se acerta só a quadra, abre o aviso
        // "Marcar quadra como feita" (nunca marca a quadra sem a confirmação).
        m.on("click", (e) => {
          const casaTocada = m.queryRenderedFeatures(e.point, {
            layers: ["casas-fundo"],
          })[0];
          if (casaTocada) {
            const casa = casasRef.current.find((c) => c.id === (casaTocada.properties?.id as string | undefined));
            if (casa) tocarRef.current(casa);
            return;
          }
          if (!quadraRef.current || !descreverRef.current) return;
          const quadra = m.queryRenderedFeatures(e.point, {
            layers: ["divisoes-fundo"],
          })[0];
          const id = quadra?.properties?.id as string | undefined;
          if (!id) return;
          const info = descreverRef.current(id);
          const caixa = document.createElement("div");
          caixa.className = "space-y-2 p-1 text-sm";
          const titulo = document.createElement("p");
          titulo.className = "font-semibold text-slate-900";
          titulo.textContent = info.nome;
          const resumo = document.createElement("p");
          resumo.className = "text-xs text-slate-600";
          resumo.textContent = info.feita
            ? "Quadra já marcada como feita."
            : `${info.feitas} feitas · ${info.pendentes} sem marcar${info.naoEncontradas ? ` · ${info.naoEncontradas} não encontradas` : ""}. As casas sem marcar continuam pendentes.`;
          caixa.append(titulo, resumo);
          const popup = new maplibregl.Popup({
            closeButton: true,
            maxWidth: "16rem",
          }).setLngLat(e.lngLat);
          if (!info.feita) {
            const botao = document.createElement("button");
            botao.type = "button";
            botao.className = "w-full rounded-lg bg-[#173D35] px-3 py-2 text-sm font-semibold text-white";
            botao.textContent = "Marcar quadra como feita";
            botao.addEventListener("click", () => {
              popup.remove();
              quadraRef.current?.(id);
            });
            caixa.append(botao);
          }
          popup.setDOMContent(caixa).addTo(m);
        });
        m.on("mouseenter", "casas-fundo", () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", "casas-fundo", () => (m.getCanvas().style.cursor = ""));
        criarCamadaPontosTP(m);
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
        properties: {
          id: d.id,
          ativa: divisaoId === null || d.id === divisaoId,
          feita: quadrasFeitas.includes(d.id),
        },
      })),
    });
  }, [pronto, territorio, divisaoId, quadrasFeitas]);

  // Enquadra a quadra em trabalho (ou o território): ao marcar uma quadra, o mapa vai para a próxima.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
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

  // Pontos de testemunho público (azuis); o botão esconde, se ficarem perto de alguma casa.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    preencherPontosTP(m, pontosTp);
    mostrarPontosTP(m, pontosVisiveis);
  }, [pronto, pontosTp, pontosVisiveis]);

  // Leitura: esconder as casas e deixar só as quadras (sem o contorno do território, linhas contínuas).
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    for (const id of ["casas-fundo", "casas-borda", "condominios-borda"]) {
      m.setLayoutProperty(id, "visibility", casasVisiveis ? "visible" : "none");
    }
    const ativa = apenasQuadras && territorio.divisoes.length > 0;
    m.setPaintProperty("limite-borda", "line-opacity", ativa ? 0 : 1);
    m.setPaintProperty("divisoes-borda", "line-dasharray", ativa ? [1, 0] : [4, 2]);
  }, [pronto, casasVisiveis, apenasQuadras, territorio.divisoes.length]);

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
                {leitura
                  ? construcoes
                    ? "Ocultar prédios"
                    : "Exibir prédios"
                  : construcoes
                    ? "Ocultar prédios do mapa"
                    : "Exibir prédios do mapa"}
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
              {leitura && (
                <>
                  <button
                    type="button"
                    onClick={() => setCasasVisiveis((c) => !c)}
                    aria-pressed={!casasVisiveis}
                    className="flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
                  >
                    <Home className="size-4" />
                    {casasVisiveis ? "Ocultar casas" : "Exibir casas"}
                  </button>
                  {territorio.divisoes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setApenasQuadras((a) => !a)}
                      aria-pressed={apenasQuadras}
                      className="flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
                    >
                      <SquareDashed className="size-4" />
                      {apenasQuadras ? "Exibir contorno do território" : "Apenas quadras"}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
