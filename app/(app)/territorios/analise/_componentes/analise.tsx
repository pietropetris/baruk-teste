"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  CalendarSearch,
  ChartLine,
  CircleAlert,
  ClipboardCheck,
  Loader2,
  MapPinCheck,
  PartyPopper,
  Search,
  UserRound,
} from "lucide-react";
import {
  agruparRegistros,
  dataBR,
  descreverQuadras,
  DIAS,
  enriquecer,
  feriadoContraComum,
  percentual,
  porDiaPeriodo,
  ROTULO_PERIODO,
  somarAtividades,
  type Atividade,
} from "@/lib/territorios/analise";
import type { ConfigMapa } from "@/lib/territorios/config";
import { CampoData } from "../../../_visao/campo-data";
import { carregarAtividades, carregarMapaAnalise, type MapaAnalise, type PedidoAnalise } from "../actions";
import { BarraProporcao, BarrasPorUnidade, COR, FeriadoContraComum, Indicador, MapaDeCalor } from "./graficos";
import { MapaAnalise as Mapa } from "./mapa-analise";

type Modo = "registro" | "ultima" | "medias";

const MODOS: {
  id: Modo;
  rotulo: string;
  detalhe: string;
  icone: typeof ChartLine;
}[] = [
  {
    id: "registro",
    rotulo: "Registros",
    detalhe: "Um dia ou um período, quadra a quadra",
    icone: CalendarSearch,
  },
  {
    id: "ultima",
    rotulo: "Última cobertura",
    detalhe: "O último fechamento de cada quadra",
    icone: MapPinCheck,
  },
  {
    id: "medias",
    rotulo: "Médias",
    detalhe: "Dia da semana e período, nos últimos meses",
    icone: ChartLine,
  },
];

const MAXIMO_NO_MAPA = 400;

/** Nomes curtos para as abas do celular. */
const ROTULO_CURTO: Record<Modo, string> = {
  registro: "Registros",
  ultima: "Última",
  medias: "Médias",
};

function Secao({ titulo, children, dica }: { titulo: string; children: React.ReactNode; dica?: string }) {
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm sm:p-5">
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{titulo}</h2>
        {dica && <p className="mt-0.5 text-xs text-slate-500">{dica}</p>}
      </div>
      {children}
    </section>
  );
}

/** "AAAA-MM-DD" menos N dias (aritmética em UTC, só para o padrão do período). */
function menosDias(iso: string, n: number) {
  const [a, m, d] = iso.split("-").map(Number);
  const x = new Date(Date.UTC(a, m - 1, d - n));
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`;
}

export function Analise({ config, hoje }: { config: ConfigMapa; hoje: string }) {
  const [modo, setModo] = useState<Modo>("registro");
  const [tipoData, setTipoData] = useState<"dia" | "periodo">("periodo");
  const [meses, setMeses] = useState<3 | 6 | 12>(3);
  const [atividades, setAtividades] = useState<Atividade[] | null>(null);
  const [escolhidos, setEscolhidos] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const [buscando, iniciar] = useTransition();
  const [mapa, setMapa] = useState<MapaAnalise | null>(null);
  const [carregandoMapa, setCarregandoMapa] = useState(false);
  const pedidoAtual = useRef(0);

  function buscar(pedido: PedidoAnalise) {
    setErro(null);
    iniciar(async () => {
      const r = await carregarAtividades(pedido);
      if (!r.ok) {
        setErro(r.mensagem);
        setAtividades(null);
        return;
      }
      const lista = enriquecer(r.atividades);
      setAtividades(lista);
      // Em Registros, começa pelo mais recente.
      const regs = agruparRegistros(lista);
      setEscolhidos(new Set(pedido.modo === "registro" && regs[0] ? [regs[0].chave] : []));
    });
  }

  // Abre já com os últimos 30 dias.
  useEffect(() => {
    const t = setTimeout(() => buscar({ modo: "registro", de: menosDias(hoje, 30), ate: hoje }), 0);
    return () => clearTimeout(t);
  }, [hoje]);

  function trocarModo(novo: Modo) {
    if (novo === modo) return;
    setModo(novo);
    setAtividades(null);
    setMapa(null);
    if (novo === "ultima") buscar({ modo: "ultima" });
    else if (novo === "medias") buscar({ modo: "medias", meses });
    else buscar({ modo: "registro", de: menosDias(hoje, 30), ate: hoje });
  }

  function aoBuscarDatas(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const de = String(f.get("de") ?? "");
    const ate = tipoData === "dia" ? de : String(f.get("ate") ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(de) || !/^\d{4}-\d{2}-\d{2}$/.test(ate)) {
      setErro("Preencha a data completa (dd/mm/aaaa).");
      return;
    }
    if (de > ate) {
      setErro("A data inicial vem antes da final.");
      return;
    }
    buscar({ modo: "registro", de, ate });
  }

  const registros = useMemo(() => (atividades ? agruparRegistros(atividades) : []), [atividades]);
  const emFoco = useMemo<Atividade[]>(() => {
    if (!atividades) return [];
    if (modo !== "registro") return atividades;
    return registros.filter((r) => escolhidos.has(r.chave)).flatMap((r) => r.atividades);
  }, [atividades, modo, registros, escolhidos]);

  const totais = useMemo(() => somarAtividades(emFoco), [emFoco]);
  const celulas = useMemo(() => porDiaPeriodo(emFoco), [emFoco]);
  const feriados = useMemo(() => feriadoContraComum(emFoco), [emFoco]);

  // Mapa: atividades em foco (no máximo 400 de uma vez).
  const idsMapa = useMemo(() => emFoco.slice(0, MAXIMO_NO_MAPA).map((a) => a.atividade_id), [emFoco]);
  const chaveMapa = idsMapa.join(",");
  useEffect(() => {
    if (modo === "medias") return;
    const eu = ++pedidoAtual.current;
    const t = setTimeout(async () => {
      if (idsMapa.length === 0) {
        setMapa(null);
        return;
      }
      setCarregandoMapa(true);
      const r = await carregarMapaAnalise(idsMapa);
      if (eu !== pedidoAtual.current) return;
      setCarregandoMapa(false);
      setMapa(r.ok ? r.mapa : null);
      if (!r.ok) setErro(r.mensagem);
    }, 250);
    return () => clearTimeout(t);
    // chaveMapa resume idsMapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveMapa, modo]);

  const cobertura = percentual(totais.feitas, totais.total);
  const comNomes = emFoco.some((a) => a.dirigente_nome || a.manual);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Análise de territórios</h1>
        <p className="mt-1 text-sm text-slate-500">
          Como foi a cobertura: casas feitas e pendentes no mapa, por dia da semana, horário e feriado.
        </p>
      </div>

      {/* Desktop: três cartões. Celular: abas com ícone e a descrição da escolhida embaixo. */}
      <div className="hidden gap-4 lg:grid lg:grid-cols-3" role="radiogroup" aria-label="O que analisar">
        {MODOS.map(({ id, rotulo, detalhe, icone: Icone }) => {
          const marcado = modo === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={marcado}
              onClick={() => trocarModo(id)}
              className={`flex items-center gap-4 rounded-2xl p-4 text-left shadow-sm transition focus-visible:outline-2 focus-visible:outline-primaria-600 ${
                marcado
                  ? "border-2 border-primaria-600 bg-primaria-100"
                  : "border-2 border-transparent bg-white hover:border-primaria-300"
              }`}
            >
              <span
                className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${marcado ? "bg-white text-primaria-800" : "bg-primaria-100 text-primaria-700"}`}
              >
                <Icone className="size-6" />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-bold text-slate-900">{rotulo}</span>
                <span className="block text-base text-slate-600">{detalhe}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="space-y-3 lg:hidden">
        <div
          role="tablist"
          aria-label="O que analisar"
          className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-200/60 p-1"
        >
          {MODOS.map(({ id, icone: Icone }) => {
            const marcado = modo === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={marcado}
                onClick={() => trocarModo(id)}
                className={`flex flex-col items-center gap-1 rounded-xl px-2 py-2.5 text-base font-semibold transition ${
                  marcado ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icone className="size-5" />
                {ROTULO_CURTO[id]}
              </button>
            );
          })}
        </div>
        <p className="text-base text-slate-500">{MODOS.find((m) => m.id === modo)?.detalhe}</p>
      </div>

      {modo === "registro" && (
        <form
          onSubmit={aoBuscarDatas}
          className="flex flex-col gap-4 rounded-3xl bg-white p-5 shadow-sm lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-end lg:gap-5"
        >
          <div className="space-y-1.5">
            <span className="label hidden lg:block">Data</span>
            <div
              className="flex w-full gap-1 rounded-2xl bg-slate-200/60 p-1 lg:w-auto"
              role="group"
              aria-label="Um dia ou um período"
            >
              {(["dia", "periodo"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipoData(t)}
                  aria-pressed={tipoData === t}
                  className={`flex-1 rounded-xl px-5 py-3 text-base font-semibold whitespace-nowrap transition ${tipoData === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
                >
                  {t === "dia" ? "Um dia" : "Período"}
                </button>
              ))}
            </div>
          </div>
          <div key={tipoData} className="grid grid-cols-2 gap-3 lg:max-w-md lg:[&>*]:min-w-0">
            <CampoData
              id="analise-de"
              name="de"
              rotulo={tipoData === "dia" ? "Dia" : "De"}
              valorInicial={tipoData === "dia" ? hoje : menosDias(hoje, 30)}
              semDica
            />
            {tipoData === "periodo" && (
              <CampoData id="analise-ate" name="ate" rotulo="Até" valorInicial={hoje} semDica />
            )}
          </div>
          <div>
            <button
              type="submit"
              disabled={buscando}
              className="btn-primary h-12 w-full gap-2 px-6 text-base whitespace-nowrap lg:w-auto"
            >
              {buscando ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
              Ver registros
            </button>
          </div>
        </form>
      )}

      {modo === "medias" && (
        <div className="flex flex-wrap items-center gap-2 rounded-3xl bg-white p-5 shadow-sm">
          <span className="text-base text-slate-600">Últimos</span>
          {([3, 6, 12] as const).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={meses === n}
              onClick={() => {
                setMeses(n);
                buscar({ modo: "medias", meses: n });
              }}
              className={`rounded-xl border-2 px-5 py-2.5 text-base font-semibold transition ${
                meses === n
                  ? "border-primaria-600 bg-primaria-100 text-primaria-900"
                  : "border-transparent bg-slate-100 text-slate-600 hover:border-primaria-300"
              }`}
            >
              {n} meses
            </button>
          ))}
        </div>
      )}

      {erro && (
        <p role="alert" className="flex items-start gap-1.5 text-sm text-red-700">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {erro}
        </p>
      )}
      {buscando && !atividades && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Carregando…
        </p>
      )}

      {atividades && atividades.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-slate-300 px-6 py-14 text-center">
          <span className="flex size-16 items-center justify-center rounded-2xl bg-primaria-100 text-primaria-800">
            <CalendarSearch className="size-8" />
          </span>
          <p className="text-xl font-bold text-slate-900">
            {modo === "ultima"
              ? "Ainda não há quadra concluída registrada"
              : "Nenhuma quadra foi dada como feita neste período"}
          </p>
          {modo !== "ultima" && <p className="text-base text-slate-500">Escolha outro período.</p>}
        </div>
      )}

      {atividades && atividades.length > 0 && (
        <>
          {modo === "registro" && (
            <Secao
              titulo={`${registros.length} ${registros.length === 1 ? "registro" : "registros"} no período`}
              dica="Toque para escolher um ou mais; o mapa e os gráficos mostram só os escolhidos."
            >
              <div className="flex flex-wrap gap-3 text-xs font-medium text-primaria-700">
                <button
                  type="button"
                  onClick={() => setEscolhidos(new Set(registros.map((r) => r.chave)))}
                  className="hover:underline"
                >
                  Escolher todos
                </button>
                <button type="button" onClick={() => setEscolhidos(new Set())} className="hover:underline">
                  Limpar
                </button>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {registros.map((r) => {
                  const marcado = escolhidos.has(r.chave);
                  const t = somarAtividades(r.atividades);
                  return (
                    <li key={r.chave}>
                      <button
                        type="button"
                        aria-pressed={marcado}
                        onClick={() =>
                          setEscolhidos((atuais) => {
                            const novo = new Set(atuais);
                            if (marcado) novo.delete(r.chave);
                            else novo.add(r.chave);
                            return novo;
                          })
                        }
                        className={`w-full rounded-xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-primaria-600 ${
                          marcado
                            ? "border-primaria-600 bg-primaria-50 ring-1 ring-primaria-600"
                            : "border-slate-200 bg-white hover:border-primaria-300"
                        }`}
                      >
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-900">{descreverQuadras(r)}</span>
                          <span className="shrink-0 text-xs text-slate-500">Território {r.territorioNumero}</span>
                        </span>
                        <span className="mt-0.5 block text-xs text-slate-600">
                          {DIAS[r.diaSemana]}, {dataBR(r.data)} · {r.hora} ({ROTULO_PERIODO[r.periodo].toLowerCase()})
                        </span>
                        {r.manual ? (
                          <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                            <ClipboardCheck className="size-3.5" /> Informada
                            {r.informadoPor ? ` por ${r.informadoPor}` : ""}
                          </span>
                        ) : (
                          r.dirigente && (
                            <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                              <UserRound className="size-3.5" /> {r.dirigente}
                            </span>
                          )
                        )}
                        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span style={{ color: COR.feito }} className="font-medium">
                            {t.feitas} feitas
                          </span>
                          <span className="text-slate-500">{t.pendentes} pendentes</span>
                          {r.feriado && (
                            <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
                              <PartyPopper className="size-3" /> {r.feriado}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Secao>
          )}

          {emFoco.length === 0 ? (
            <p className="text-sm text-slate-500">Escolha ao menos um registro.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
                {modo === "medias" ? (
                  <>
                    <Indicador
                      valor={String(totais.atividades)}
                      rotulo="Quadras concluídas"
                      detalhe={`em ${meses} meses`}
                    />
                    <Indicador
                      valor={(totais.atividades ? totais.feitas / totais.atividades : 0).toLocaleString("pt-BR", {
                        maximumFractionDigits: 1,
                      })}
                      rotulo="Casas feitas por quadra"
                      cor={COR.feito}
                    />
                    <Indicador
                      valor={(totais.atividades ? totais.pendentes / totais.atividades : 0).toLocaleString("pt-BR", {
                        maximumFractionDigits: 1,
                      })}
                      rotulo="Pendentes por quadra"
                      cor={COR.pendente}
                    />
                    <Indicador
                      valor={`${cobertura}%`}
                      rotulo="Cobertura das casas"
                      detalhe={`${totais.feitas} de ${totais.total}`}
                    />
                  </>
                ) : (
                  <>
                    <Indicador valor={String(totais.feitas)} rotulo="Casas feitas" cor={COR.feito} />
                    <Indicador
                      valor={String(totais.naoEncontradas)}
                      rotulo="Não encontradas"
                      cor={COR.nao_encontrado}
                    />
                    <Indicador valor={String(totais.pendentes)} rotulo="Pendentes" cor={COR.pendente} />
                    <Indicador
                      valor={`${cobertura}%`}
                      rotulo="Cobertura"
                      detalhe={`${totais.atividades} ${totais.atividades === 1 ? "quadra" : "quadras"}`}
                    />
                  </>
                )}
              </div>

              {modo !== "medias" && <Mapa config={config} dados={mapa} carregando={carregandoMapa} />}
              {modo !== "medias" && emFoco.length > MAXIMO_NO_MAPA && (
                <p className="text-xs text-slate-500">O mapa mostra as {MAXIMO_NO_MAPA} atividades mais recentes.</p>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <Secao titulo="Feitas e pendentes" dica="Todas as casas dos registros escolhidos.">
                  <BarraProporcao t={totais} />
                </Secao>
                <Secao
                  titulo="Feriado ou dia comum"
                  dica="Média de casas feitas por quadra. Feriados nacionais; os municipais não entram."
                >
                  <FeriadoContraComum {...feriados} />
                </Secao>
              </div>

              <Secao
                titulo={modo === "medias" ? "Dia da semana e período" : "Quando foi feito"}
                dica={modo === "medias" ? `Médias dos últimos ${meses} meses.` : undefined}
              >
                <MapaDeCalor celulas={celulas} metricaInicial={modo === "medias" ? "media" : "casas"} />
              </Secao>

              {modo !== "medias" && (
                <Secao titulo="Quadra por quadra" dica="Onde ficaram casas pendentes.">
                  <BarrasPorUnidade atividades={emFoco} />
                </Secao>
              )}

              <details className="rounded-2xl bg-white p-4 text-sm shadow-sm">
                <summary className="cursor-pointer font-medium text-slate-700">Ver como tabela</summary>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[34rem] text-left text-xs">
                    <thead className="text-slate-500">
                      <tr>
                        <th className="py-1 pr-3 font-medium">Data</th>
                        <th className="py-1 pr-3 font-medium">Quando</th>
                        <th className="py-1 pr-3 font-medium">Unidade</th>
                        {comNomes && <th className="py-1 pr-3 font-medium">Dirigente</th>}
                        <th className="py-1 pr-3 text-right font-medium">Feitas</th>
                        <th className="py-1 pr-3 text-right font-medium">Não enc.</th>
                        <th className="py-1 text-right font-medium">Pendentes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-slate-700">
                      {emFoco.slice(0, 300).map((a) => (
                        <tr key={a.atividade_id}>
                          <td className="py-1 pr-3 whitespace-nowrap">
                            {dataBR(a.data_local)}
                            {a.feriado ? ` (${a.feriado})` : ""}
                          </td>
                          <td className="py-1 pr-3 whitespace-nowrap">
                            {DIAS[a.dia_semana]}, {a.hora_local.slice(0, 5)}
                          </td>
                          <td className="py-1 pr-3">
                            T{a.territorio_numero} ·{" "}
                            {a.territorio_inteiro || !a.divisao_nome ? "inteiro" : a.divisao_nome}
                          </td>
                          {comNomes && (
                            <td className="py-1 pr-3">
                              {a.manual
                                ? `Informada${a.informado_por ? ` por ${a.informado_por}` : ""}`
                                : (a.dirigente_nome ?? "—")}
                            </td>
                          )}
                          <td className="py-1 pr-3 text-right tabular-nums">{a.casas_feitas}</td>
                          <td className="py-1 pr-3 text-right tabular-nums">{a.casas_nao_encontradas}</td>
                          <td className="py-1 text-right tabular-nums">{a.casas_pendentes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          )}
        </>
      )}
    </div>
  );
}
