"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Map as MapaMapLibre, GeoJSONSource, LngLatBoundsLike } from "maplibre-gl";
import type { TerraDraw } from "terra-draw";
import type { Feature, FeatureCollection, Polygon, Position } from "geojson";
import {
  Building2,
  Layers,
  Scan,
  Type,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
  Undo2,
  X,
} from "lucide-react";
import { criarAderencia } from "@/lib/territorios/aderencia";
import { interiorAEsquerda } from "@/lib/territorios/cartao";
import { mostrarConstrucoesDoMapa } from "@/lib/territorios/camadas";
import { COR_PONTO_TP, criarCamadaPontosTP, mostrarPontosTP, preencherPontosTP } from "@/lib/tp/camada";
import type { PontoTP } from "@/lib/tp/tipos";
import type { ConfigMapa } from "@/lib/territorios/config";
import type { Candidata, FontesCasas } from "@/lib/territorios/importar";
import { compararNumero, formatarArea, type LimiteDesenhado, type Territorio } from "@/lib/territorios/tipos";
import {
  carregarDivisoes,
  carregarImoveis,
  excluirTerritorio,
  salvarTerritorio,
  type Divisao,
  type Imovel,
  type TerritorioState,
} from "../actions";
import {
  COR_TIPO,
  DetalheCasa,
  type TipoDesenhoCasa,
  FormCasa,
  PainelImportar,
  ResumoCasas,
  ROTULO_TIPO,
} from "./casas";
import { AjudaMapa } from "./ajuda-mapa";
import { GrupoDoTerritorio } from "./grupo-do-territorio";
import { Historico } from "./historico";
import { BotaoCartao } from "../../campo-territorio/_componentes/botao-cartao";
import { FormDivisao, ResumoDivisoes } from "./divisoes";

// Mapa dos territórios: MapLibre mostra os limites salvos; o terra-draw
// desenha e edita o limite do território aberto. O banco valida e corrige o
// desenho (salvar_territorio, migração 028).

// lista: territórios; novo/editar: limite; casa: nova casa ou dados de uma;
// importar: busca de casas com prévia; divisao: quadra ou parte interna.
type Modo = "lista" | "novo" | "editar" | "casa" | "importar" | "divisao";

const VERMELHO = "#DC2626";

function colecaoCasas(imoveis: Imovel[], selecionada: string | null): FeatureCollection {
  return {
    type: "FeatureCollection",
    // As unidades repetem o contorno do prédio: não se desenham. Condomínios vão
    // primeiro (ficam por baixo das casas).
    features: [...imoveis]
      .filter((i) => i.tipo !== "unidade")
      .sort((a, b) => Number(b.tipo === "condominio") - Number(a.tipo === "condominio"))
      .map((i) => ({
        type: "Feature",
        geometry: i.contorno,
        properties: {
          id: i.id,
          nao_visitar: i.nao_visitar,
          selecionada: i.id === selecionada,
          tipo: i.tipo,
          // Prédio e condomínio só mostram título se tiverem nome.
          titulo: i.nome ?? (i.tipo === "moradia_irmao" || i.tipo === "salao" ? ROTULO_TIPO[i.tipo] : ""),
        },
      })),
  };
}

function colecaoDivisoes(divisoes: Divisao[], oculta: string | null): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: divisoes
      .filter((d) => d.id !== oculta)
      .map((d) => ({
        type: "Feature",
        geometry: interiorAEsquerda(d.contorno),
        properties: { id: d.id, nome: d.nome },
      })),
  };
}

const VERDE = "#173D35";
const SEM_PONTOS_TP: PontoTP[] = [];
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
  return Number.isFinite(o)
    ? [
        [o, s],
        [l, n],
      ]
    : null;
}

function dentro(ponto: Position, anel: Position[]) {
  let in_ = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    if (yi > ponto[1] !== yj > ponto[1] && ponto[0] < ((xj - xi) * (ponto[1] - yi)) / (yj - yi) + xi) in_ = !in_;
  }
  return in_;
}

/** Ponto dentro da maior parte do território, o mais perto do centro (para o número). */
function pontoCentral(limite: Territorio["limite"]): Position {
  const anel = limite.coordinates.map((p) => p[0]).sort((a, b) => Math.abs(areaAnel(b)) - Math.abs(areaAnel(a)))[0];
  const [o, s, l, n] = anel.reduce(
    (c, [x, y]) => [Math.min(c[0], x), Math.min(c[1], y), Math.max(c[2], x), Math.max(c[3], y)],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const centro: Position = [(o + l) / 2, (s + n) / 2];
  if (dentro(centro, anel)) return centro;
  // Forma côncava: procura numa grade o ponto de dentro mais perto do centro.
  let melhor: Position = anel[0];
  let menor = Infinity;
  for (let i = 0; i <= 20; i++)
    for (let j = 0; j <= 20; j++) {
      const p: Position = [o + ((l - o) * i) / 20, s + ((n - s) * j) / 20];
      const d = (p[0] - centro[0]) ** 2 + (p[1] - centro[1]) ** 2;
      if (d < menor && dentro(p, anel)) {
        menor = d;
        melhor = p;
      }
    }
  return melhor;
}

function areaAnel(anel: Position[]) {
  let a = 0;
  for (let i = 0; i < anel.length - 1; i++) a += anel[i][0] * anel[i + 1][1] - anel[i + 1][0] * anel[i][1];
  return a / 2;
}

/** Um ponto por território, para o número aparecer uma vez só, no centro. */
function colecaoNumeros(territorios: Territorio[], oculto: string | null): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: territorios
      .filter((t) => t.id !== oculto)
      .map((t) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: pontoCentral(t.limite) },
        properties: { numero: t.numero },
      })),
  };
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
        properties: {
          id: t.id,
          numero: t.numero,
          selecionado: t.id === selecionado,
          rural: t.tipo === "rural",
        },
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

/**
 * Coluna da direita: a partir do tablet rola sozinha e o mapa fica parado. A altura
 * máxima é medida (o que há acima dela varia com a tela e o zoom), para o fim do
 * conteúdo nunca ficar abaixo da borda da janela.
 */
function PainelLateral({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ajustar = () => {
      if (!window.matchMedia("(min-width: 768px)").matches) {
        el.style.maxHeight = "";
        return;
      }
      const topo = Math.max(el.getBoundingClientRect().top, 16);
      el.style.maxHeight = `${Math.max(window.innerHeight - topo - 16, 240)}px`;
    };
    ajustar();
    window.addEventListener("resize", ajustar);
    window.addEventListener("scroll", ajustar, { passive: true });
    return () => {
      window.removeEventListener("resize", ajustar);
      window.removeEventListener("scroll", ajustar);
    };
  }, []);
  return (
    <div ref={ref} className="space-y-4 md:overflow-y-auto md:pb-1">
      {children}
    </div>
  );
}

export function MapaTerritorios({
  territorios,
  config,
  local,
  fontes,
  casasPorTerritorio,
  podeNaoVisitar,
  podeEditar,
  grupos = [],
  grupoDosTerritorios = {},
  pontosTp = SEM_PONTOS_TP,
}: {
  territorios: Territorio[];
  config: ConfigMapa;
  local: LocalCongregacao | null;
  fontes: FontesCasas;
  casasPorTerritorio: Record<string, number>;
  podeNaoVisitar: boolean;
  /** false = só vê (dirigente de campo e superintendente de grupo; migração 034). */
  podeEditar: boolean;
  /** Grupos de campo e o grupo de cada território (migração 051). */
  grupos?: { id: number; nome: string }[];
  grupoDosTerritorios?: Record<string, number>;
  /** Pontos de testemunho público (azuis), com botão para esconder (migração 053). */
  pontosTp?: PontoTP[];
}) {
  const ordenados = useMemo(() => [...territorios].sort((a, b) => compararNumero(a.numero, b.numero)), [territorios]);
  const elemento = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaMapLibre | null>(null);
  const desenho = useRef<TerraDraw | null>(null);
  const [pronto, setPronto] = useState(false);
  const [falhaMapa, setFalhaMapa] = useState(false);
  const [satelite, setSatelite] = useState(false);
  const [construcoes, setConstrucoes] = useState(true);
  const [pontosVisiveis, setPontosVisiveis] = useState(true);
  const [soQuadras, setSoQuadras] = useState(true);
  const [nomes, setNomes] = useState(true);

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
  const [tipoDesenho, setTipoDesenho] = useState<TipoDesenhoCasa>("rectangle");
  const [previa, setPrevia] = useState<Candidata[] | null>(null);
  // Quadras e partes do território selecionado (migração 031).
  const [divisoes, setDivisoes] = useState<Divisao[]>([]);
  const [carregandoDivisoes, setCarregandoDivisoes] = useState(false);
  const [erroDivisoes, setErroDivisoes] = useState<string | null>(null);
  const [versaoDivisoes, setVersaoDivisoes] = useState(0);
  const [divisaoSelecionada, setDivisaoSelecionada] = useState<string | null>(null);
  const [divisaoRascunho, setDivisaoRascunho] = useState<Polygon | null>(null);
  // A divisão aberta está no desenho (só as de uma área); senão continua no mapa.
  const [divisaoNoDesenho, setDivisaoNoDesenho] = useState(false);
  // O aviso de "salvo" some ao mexer em outra coisa.
  const [avisoVisivel, setAvisoVisivel] = useState(false);
  // O clique no mapa é registrado uma vez; a função sempre vê o estado atual.
  const abrirDivisaoRef = useRef<(id: string) => void>(() => {});
  const podeEditarRef = useRef(podeEditar);
  useEffect(() => {
    podeEditarRef.current = podeEditar;
  }, [podeEditar]);
  const modoRef = useRef(modo);
  const cantosRef = useRef<Position[]>([]);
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
      m.addControl(
        new maplibregl.GeolocateControl({
          positionOptions: { enableHighAccuracy: true },
        }),
        "top-right",
      );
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
          data: { type: "FeatureCollection", features: [] },
        });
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
        m.addSource("divisoes", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        m.addLayer({
          id: "divisoes-fundo",
          type: "fill",
          source: "divisoes",
          paint: { "fill-color": VERDE, "fill-opacity": 0.06 },
        });
        m.addLayer({
          id: "divisoes-borda",
          type: "line",
          source: "divisoes",
          paint: {
            "line-color": VERDE,
            "line-width": 2,
            "line-offset": -1,
            "line-dasharray": [4, 2],
          },
        });
        m.addSource("casas", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        m.addLayer({
          id: "casas-fundo",
          type: "fill",
          source: "casas",
          paint: {
            "fill-color": [
              "case",
              ["get", "selecionada"],
              "#FFFFFF",
              ["==", ["get", "tipo"], "moradia_irmao"],
              COR_TIPO.moradia_irmao,
              ["==", ["get", "tipo"], "salao"],
              COR_TIPO.salao,
              ["get", "nao_visitar"],
              VERMELHO,
              DOURADO,
            ],
            "fill-opacity": ["case", ["==", ["get", "tipo"], "condominio"], 0, ["get", "selecionada"], 0.8, 0.55],
          },
        });
        m.addLayer({
          id: "casas-borda",
          type: "line",
          source: "casas",
          paint: {
            "line-color": [
              "case",
              ["get", "nao_visitar"],
              VERMELHO,
              ["==", ["get", "tipo"], "moradia_irmao"],
              COR_TIPO.moradia_irmao,
              ["==", ["get", "tipo"], "salao"],
              COR_TIPO.salao,
              ["==", ["get", "tipo"], "predio"],
              COR_TIPO.predio,
              ["==", ["get", "tipo"], "condominio"],
              COR_TIPO.condominio,
              VERDE,
            ],
            "line-width": ["case", ["get", "selecionada"], 2.5, ["==", ["get", "tipo"], "predio"], 2.5, 1],
          },
        });
        m.addSource("previa", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
        m.addLayer({
          id: "previa-borda",
          type: "line",
          source: "previa",
          paint: {
            "line-color": "#0EA5E9",
            "line-width": 1.5,
            "line-dasharray": [2, 1],
          },
        });

        m.addSource("territorios-numeros", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });

        // O estilo pode não ter fontes: sem rótulo, o resto continua.
        if (m.getStyle().glyphs) {
          m.addLayer({
            id: "territorios-numero",
            type: "symbol",
            source: "territorios-numeros",
            layout: {
              "text-field": ["get", "numero"],
              "text-size": 14,
              "text-font": ["Noto Sans Bold"],
            },
            paint: {
              "text-color": VERDE,
              "text-halo-color": "#FFFFFF",
              "text-halo-width": 2,
            },
          });
          // Título das moradias de irmãos e dos Salões do Reino.
          m.addLayer({
            id: "casas-titulo",
            type: "symbol",
            source: "casas",
            minzoom: 16,
            filter: ["!=", ["get", "titulo"], ""],
            layout: {
              "text-field": ["get", "titulo"],
              "text-size": 11,
              "text-offset": [0, -1.2],
              "text-font": ["Noto Sans Bold"],
            },
            paint: {
              "text-color": VERDE,
              "text-halo-color": "#FFFFFF",
              "text-halo-width": 2,
            },
          });
          m.addLayer({
            id: "divisoes-nome",
            type: "symbol",
            source: "divisoes",
            minzoom: 15,
            layout: {
              "text-field": ["get", "nome"],
              "text-size": 12,
              "text-font": ["Noto Sans Bold"],
            },
            paint: {
              "text-color": VERDE,
              "text-halo-color": "#FFFFFF",
              "text-halo-width": 2,
            },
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
        m.on("click", "divisoes-fundo", (e) => {
          if (modoRef.current !== "lista" || !podeEditarRef.current) return;
          if (desenho.current?.getMode() !== "static") return;
          // Toque numa casa: fica com a casa (acima).
          if (m.queryRenderedFeatures(e.point, { layers: ["casas-fundo"] }).length) return;
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (!id) return;
          abrirDivisaoRef.current(id);
        });
        m.on("click", "territorios-fundo", (e) => {
          if (modoRef.current !== "lista") return;
          // Toque numa casa ou numa quadra: fica com ela (acima).
          if (
            m.queryRenderedFeatures(e.point, {
              layers: ["casas-fundo", "divisoes-fundo"],
            }).length
          )
            return;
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
              // Quadras: o cursor gruda nos cantos já desenhados e na borda externa das ruas
              // (Shift desliga). Território e casas desenham livres.
              snapping: {
                toCustom: criarAderencia(m, {
                  // Só ao posicionar pontos novos de uma quadra; mover vértices existentes (modo de edição) é livre.
                  ativo: () => modoRef.current === "divisao" && desenho.current?.getMode() === "polygon",
                  cantos: () => cantosRef.current,
                }),
                showSnappingPoint: true,
              },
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
              styles: {
                fillColor: DOURADO,
                fillOpacity: 0.6,
                outlineColor: VERDE,
                outlineWidth: 2,
              },
            }),
            new td.TerraDrawAngledRectangleMode({
              styles: {
                fillColor: DOURADO,
                fillOpacity: 0.6,
                outlineColor: VERDE,
                outlineWidth: 2,
              },
            }),
            new td.TerraDrawSelectMode({
              flags: {
                polygon: {
                  feature: {
                    draggable: false,
                    coordinates: {
                      midpoints: true,
                      draggable: true,
                      deletable: true,
                    },
                  },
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
          if (
            contexto.mode === "rectangle" ||
            contexto.mode === "angled-rectangle" ||
            (contexto.mode === "polygon" && modoRef.current === "casa")
          ) {
            const f = d.getSnapshotFeature(id);
            if (f?.geometry.type === "Polygon") setCasaRascunho(f.geometry as Polygon);
            setDesenhando(false);
            const outras = d
              .getSnapshot()
              .filter((x) => x.id !== id)
              .map((x) => x.id!);
            if (outras.length) d.removeFeatures(outras);
            return;
          }
          if (contexto.mode !== "polygon") return;
          const f = d.getSnapshotFeature(id);
          if (f?.geometry.type === "Polygon") {
            if (modoRef.current === "divisao") setDivisaoRascunho(f.geometry as Polygon);
            else setRascunho(f.geometry as Polygon);
          }
          setDesenhando(false);
          d.setMode("select");
          d.selectFeature(id);
        });
        // Vértice movido, inserido ou apagado.
        d.on("change", () => {
          if (modoRef.current === "casa") return;
          const f = d.getSnapshot().find((x) => x.geometry.type === "Polygon" && !x.properties.currentlyDrawing);
          if (!f) return;
          if (modoRef.current === "divisao") setDivisaoRascunho(f.geometry as Polygon);
          else setRascunho(f.geometry as Polygon);
        });
        desenho.current = d;
        criarCamadaPontosTP(m);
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
    (mapa.current?.getSource("territorios-numeros") as GeoJSONSource | undefined)?.setData(
      colecaoNumeros(ordenados, modo === "editar" ? selecionado : null),
    );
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

  // Quadras e partes do território selecionado.
  useEffect(() => {
    if (!selecionado) return;
    let ativo = true;
    (async () => {
      setCarregandoDivisoes(true);
      setErroDivisoes(null);
      const r = await carregarDivisoes(selecionado);
      if (!ativo) return;
      setCarregandoDivisoes(false);
      if (r.erro) setErroDivisoes(r.erro);
      setDivisoes(r.divisoes ?? []);
    })();
    return () => {
      ativo = false;
    };
  }, [selecionado, versaoDivisoes]);

  // Cantos das quadras já desenhadas (menos a que está sendo editada) e do território,
  // para o cursor encaixar ao desenhar uma quadra.
  useEffect(() => {
    const aneis = [
      ...divisoes.filter((d) => d.id !== divisaoSelecionada).flatMap((d) => d.contorno.coordinates.flat()),
      ...(atual ? atual.limite.coordinates.flat() : []),
    ];
    cantosRef.current = aneis.flatMap((anel) => anel.slice(0, -1));
  }, [divisoes, divisaoSelecionada, atual]);

  const divisoesVisiveis = useMemo(() => (selecionado ? divisoes : []), [selecionado, divisoes]);
  useEffect(() => {
    if (!pronto) return;
    const fonte = mapa.current?.getSource("divisoes") as GeoJSONSource | undefined;
    // A que está sendo editada fica só no desenho.
    fonte?.setData(
      colecaoDivisoes(divisoesVisiveis, modo === "divisao" && divisaoNoDesenho ? divisaoSelecionada : null),
    );
  }, [pronto, divisoesVisiveis, modo, divisaoSelecionada, divisaoNoDesenho]);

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
      features: (previa ?? []).map((c) => ({
        type: "Feature",
        geometry: c.contorno,
        properties: {},
      })),
    });
  }, [pronto, previa]);

  const casaAtual = imoveis.find((i) => i.id === casaSelecionada) ?? null;

  /** Como desenhar o que está em desenho (mostrada no canto do mapa por alguns segundos). */
  const instrucao =
    modo === "divisao"
      ? "Toque nos cantos, um por um. Para fechar, toque de novo no primeiro ponto. O cursor gruda na borda das ruas e nos cantos das outras quadras; segure Shift para desligar."
      : modo === "casa"
        ? tipoDesenho === "rectangle"
          ? "Toque num canto da casa e depois no canto oposto."
          : tipoDesenho === "polygon"
            ? "Toque nos cantos da casa, um por um. Para fechar, toque de novo no primeiro ponto."
            : "Toque em dois cantos da frente da casa e depois no fundo dela."
        : "Toque nos cantos do território, um por um. Para fechar, toque de novo no primeiro ponto.";

  function novaCasa(tipo: TipoDesenhoCasa = tipoDesenho) {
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

  const divisaoAtual = divisoes.find((d) => d.id === divisaoSelecionada) ?? null;

  /** Desenha uma quadra ou parte nova. */
  function novaDivisao() {
    const d = desenho.current;
    if (!d) return;
    d.clear();
    d.setMode("polygon");
    setAvisoVisivel(false);
    setDivisaoSelecionada(null);
    setDivisaoRascunho(null);
    setDivisaoNoDesenho(false);
    setDesenhando(true);
    setModo("divisao");
  }

  /** Abre uma existente; o desenho dela é editável (se tiver uma área só). */
  function abrirDivisao(id: string) {
    const d = desenho.current;
    const div = divisoes.find((x) => x.id === id);
    if (!d || !div) return;
    d.clear();
    setAvisoVisivel(false);
    setDivisaoSelecionada(id);
    setDivisaoRascunho(null);
    setDesenhando(false);
    setModo("divisao");
    setDivisaoNoDesenho(div.contorno.coordinates.length === 1);
    if (div.contorno.coordinates.length === 1) {
      const fid = crypto.randomUUID();
      const f: Feature<Polygon> & { id: string } = {
        id: fid,
        type: "Feature",
        geometry: { type: "Polygon", coordinates: div.contorno.coordinates[0] },
        properties: { mode: "polygon" },
      };
      d.addFeatures([f as Parameters<TerraDraw["addFeatures"]>[0][number]]);
      d.setMode("select");
      d.selectFeature(fid);
    }
  }
  /** Quem só vê: enquadra a quadra; quem edita: abre para editar. */
  function verDivisao(id: string) {
    if (podeEditar) return abrirDivisao(id);
    const div = divisoes.find((x) => x.id === id);
    const limites = div ? caixa(div.contorno.coordinates) : null;
    if (limites) mapa.current?.fitBounds(limites, { padding: 60, maxZoom: 19 });
  }
  useEffect(() => {
    abrirDivisaoRef.current = abrirDivisao;
  });

  function redesenharDivisao() {
    const d = desenho.current;
    if (!d) return;
    d.clear();
    d.setMode("polygon");
    setDivisaoRascunho(null);
    setDivisaoNoDesenho(true);
    setDesenhando(true);
  }

  function fecharDivisao() {
    limparDesenho();
    setDivisaoNoDesenho(false);
    setDivisaoRascunho(null);
    setDivisaoSelecionada(null);
    setDesenhando(false);
    setModo("lista");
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
    if (local.caixa)
      m.fitBounds(
        [
          [o, s],
          [l, n],
        ],
        { padding: 20, duration: animar ? 800 : 0 },
      );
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
    m.setPaintProperty("divisoes-borda", "line-color", satelite ? DOURADO : VERDE);
    if (m.getLayer("divisoes-nome")) {
      m.setPaintProperty("divisoes-nome", "text-color", satelite ? "#FFFFFF" : VERDE);
      m.setPaintProperty("divisoes-nome", "text-halo-color", satelite ? VERDE : "#FFFFFF");
    }
    if (m.getLayer("territorios-numero")) {
      m.setPaintProperty("territorios-numero", "text-color", satelite ? "#FFFFFF" : VERDE);
      m.setPaintProperty("territorios-numero", "text-halo-color", satelite ? VERDE : "#FFFFFF");
    }
  }, [pronto, satelite, sateliteUrl]);

  // Nomes dos territórios (número) e das quadras no mapa.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    for (const id of ["territorios-numero", "divisoes-nome"]) {
      if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", nomes ? "visible" : "none");
    }
  }, [pronto, nomes]);

  // Visão "só quadras": some o contorno do território aberto e as quadras ficam contínuas.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    // Sem quadras o contorno é a única borda: a visão não se aplica.
    const ativa = soQuadras && divisoes.length > 0;
    m.setPaintProperty("territorios-borda", "line-opacity", ["case", ["get", "selecionado"], ativa ? 0 : 1, 1]);
    m.setPaintProperty("divisoes-borda", "line-dasharray", ativa ? [1, 0] : [4, 2]);
  }, [pronto, soQuadras, divisoes.length]);

  // Construções e lugares do mapa-base (prédios públicos, escolas…): esconder/exibir.
  // Pontos de testemunho público (azuis); o botão esconde, se ficarem perto de alguma casa.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    preencherPontosTP(m, pontosTp);
    mostrarPontosTP(m, pontosVisiveis);
  }, [pronto, pontosTp, pontosVisiveis]);

  useEffect(() => {
    if (pronto && mapa.current) mostrarConstrucoesDoMapa(mapa.current, construcoes);
  }, [pronto, construcoes]);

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
      setAvisoVisivel(true);
    }
    return r;
  }, INICIAL);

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
        ? {
            numero: atual.numero,
            nome: atual.nome ?? "",
            tipo: atual.tipo,
            observacoes: atual.observacoes ?? "",
          }
        : { numero: "", nome: "", tipo: "urbano", observacoes: "" };

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_18rem] lg:grid-cols-[1fr_22rem]">
      <div className="relative h-[60vh] min-h-80 overflow-hidden rounded-3xl bg-slate-100 shadow-sm md:h-[calc(100dvh-16rem)] md:min-h-[28rem] lg:h-[calc(100dvh-8.5rem)]">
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
        {pronto && (
          <div className="absolute top-2 left-2 z-10 flex max-w-[calc(100%-4rem)] flex-wrap gap-2">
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
            {divisoes.length > 0 && (
              <button
                type="button"
                onClick={() => setSoQuadras((v) => !v)}
                aria-pressed={soQuadras}
                className="flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
              >
                <Scan className="size-4" />
                {soQuadras ? "Exibir Contorno do Território" : "Só quadras"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setNomes((v) => !v)}
              aria-pressed={nomes}
              className="flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow"
            >
              <Type className="size-4" />
              {nomes ? "Ocultar nomes" : "Exibir nomes"}
            </button>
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
        {desenhando && instrucao && <AjudaMapa key={instrucao} texto={instrucao} />}
      </div>

      {/* A partir do tablet, a lista rola sozinha e o mapa fica parado. */}
      <PainelLateral>
        {modo === "divisao" && atual && podeEditar ? (
          <FormDivisao
            territorio={atual}
            divisao={divisaoAtual}
            contorno={divisaoRascunho}
            desenhando={desenhando}
            onRedesenhar={redesenharDivisao}
            onCancelar={fecharDivisao}
            onSalvo={() => {
              fecharDivisao();
              setVersaoDivisoes((v) => v + 1);
              setVersaoCasas((v) => v + 1);
            }}
            onExcluida={() => {
              fecharDivisao();
              setVersaoDivisoes((v) => v + 1);
              setVersaoCasas((v) => v + 1);
            }}
          />
        ) : modo === "casa" && atual && !podeEditar ? (
          <DetalheCasa
            casa={casaAtual}
            divisao={divisoes.find((x) => x.id === casaAtual?.divisao_id)?.nome ?? null}
            podeNaoVisitar={podeNaoVisitar}
            onFechar={fecharCasa}
            onAlterada={() => setVersaoCasas((v) => v + 1)}
          />
        ) : modo === "casa" && atual ? (
          <FormCasa
            key={casaAtual?.id ?? "nova"}
            territorio={atual.id}
            casa={casaAtual}
            contorno={casaRascunho}
            desenhando={desenhando}
            podeNaoVisitar={podeNaoVisitar}
            divisao={divisoes.find((x) => x.id === casaAtual?.divisao_id)?.nome ?? null}
            tipoDesenho={tipoDesenho}
            onTipoDesenho={(t) => novaCasa(t)}
            unidades={imoveis.filter((i) => i.tipo === "unidade")}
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
            {podeEditar && (
              <button type="button" onClick={novo} disabled={!pronto} className="btn-primary w-full">
                <Plus className="size-4" /> Novo território
              </button>
            )}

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
                Sem localização da congregação: o administrador da instalação a define em Instalação, e o mapa passa a
                abrir no município.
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
              <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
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
                <GrupoDoTerritorio
                  key={atual.id}
                  territorioId={atual.id}
                  grupoInicial={grupoDosTerritorios[atual.id] ?? null}
                  grupos={grupos}
                  podeEditar={podeEditar}
                />
                <div className={podeEditar ? "flex gap-2" : "hidden"}>
                  <button
                    type="button"
                    onClick={() => editar(atual)}
                    className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-primaria-50 disabled:opacity-60"
                  >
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
                <ResumoDivisoes
                  territorio={atual}
                  divisoes={divisoes}
                  carregando={carregandoDivisoes}
                  erro={erroDivisoes}
                  semDivisao={divisoes.length ? imoveis.filter((i) => !i.divisao_id).length : 0}
                  onAdicionar={novaDivisao}
                  onAbrir={verDivisao}
                  onMudou={() => setVersaoDivisoes((v) => v + 1)}
                  somenteLeitura={!podeEditar}
                />
                <ResumoCasas
                  imoveis={imoveis}
                  carregando={carregandoCasas}
                  erro={erroCasas}
                  somenteLeitura={!podeEditar}
                  onAdicionar={() => novaCasa()}
                  onImportar={() => {
                    setAvisoVisivel(false);
                    setModo("importar");
                  }}
                />
                {podeEditar && <BotaoCartao territorioId={atual.id} config={config} />}
                <Historico territorio={atual.id} versao={versaoDivisoes} />
              </div>
            )}

            <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl bg-white shadow-sm">
              {ordenados.length === 0 ? (
                <p className="p-4 text-sm text-slate-500">
                  {podeEditar
                    ? "Nenhum território ainda. Toque em “Novo território” e desenhe o limite no mapa."
                    : "Nenhum território cadastrado ainda."}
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
          <form
            action={acao}
            key={`${modo}-${selecionado ?? "novo"}`}
            className="space-y-4 rounded-2xl bg-white p-4 shadow-sm"
          >
            <h2 className="text-xl font-bold">
              {modo === "novo" ? "Novo território" : `Editar território ${atual?.numero ?? ""}`}
            </h2>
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
                <button
                  type="button"
                  onClick={desenharDoZero}
                  className="mt-2 flex items-center gap-1 font-medium text-primaria-700"
                >
                  <Undo2 className="size-3.5" /> Desenhar de novo
                </button>
              )}
            </div>

            {estado.status === "erro" && <p className="text-sm text-red-600">{estado.mensagem}</p>}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={cancelar}
                className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-primaria-50 disabled:opacity-60"
              >
                Cancelar
              </button>
              <button type="submit" disabled={!rascunho || salvando} className="btn-primary flex-1">
                {salvando && <Loader2 className="size-4 animate-spin" />}
                Salvar
              </button>
            </div>
          </form>
        )}
      </PainelLateral>
    </div>
  );
}
