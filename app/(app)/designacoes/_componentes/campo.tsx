"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  CalendarOff,
  CalendarRange,
  CircleAlert,
  LoaderCircle,
  MapPin,
  PencilLine,
  Repeat,
  Save,
  Settings2,
  User,
} from "lucide-react";
import {
  agruparEncontros,
  dirigenteEfetivo,
  horaCurta,
  localNaSemana,
  ROTULO_LOCAL,
  type Saida,
} from "@/lib/designacoes/campo";
import { deslocarSemana, NOMES_DIAS, rotuloDia, semanaAtual, somarDias } from "@/lib/designacoes/semana";
import { rotuloUnidade, type TerritorioDaSaida, type TerritorioOpcao } from "@/lib/territorios/tipos";
import type { Evento, PessoaDesignavel } from "@/lib/designacoes/tipos";
import { designarTerritoriosSemana, salvarDirigentes } from "../actions";
import { LinhaMarcavel } from "../../_visao/linha-marcavel";
import { SeloDia } from "../../campo/_componentes/dia-linha";
import { CampoTerritorio } from "./campo-territorio";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";

// Reuniões de campo da semana: cada saída (dia, horário, urbano ou rural) e
// o dirigente — um irmão batizado. Saídas com dirigente fixo não precisam de
// designação. "Gerenciar saídas" (quem edita) cria e altera as saídas fixas.

export function Campo({
  semana,
  saidas,
  anuladas = [],
  evento = "normal",
  grupos,
  dirigentes,
  dirigentesEncontro,
  pessoas,
  podeEditar,
  territorios,
  opcoesTerritorio,
  podeDesignarTerritorio,
  minhaPessoa,
  varias = false,
  agora = null,
}: {
  semana: string;
  /** Saídas que valem nesta semana (fixas e avulsas, sem as anuladas por evento). */
  saidas: Saida[];
  /** Saídas da semana anuladas por visita, congresso ou assembleia, com o motivo. */
  anuladas?: { saida: Saida; motivo: string }[];
  evento?: Evento;
  /** Grupos de campo (uma saída pode ser de um ou mais grupos). */
  grupos: { id: number; nome: string }[];
  /** Dirigente da semana por saída. */
  dirigentes: Record<number, string | null>;
  /** Dirigente da semana da saída (encontro) quando ela reúne vários grupos. */
  dirigentesEncontro: Record<string, string | null>;
  pessoas: PessoaDesignavel[];
  podeEditar: boolean;
  /** Território de cada saída na semana (migração 033). */
  territorios: Record<number, TerritorioDaSaida>;
  opcoesTerritorio: TerritorioOpcao[];
  podeDesignarTerritorio: boolean;
  minhaPessoa: string | null;
  /** Lista de várias semanas: as saídas fixas se gerenciam na visão de uma semana só. */
  varias?: boolean;
  /** Agora, em Brasília: a próxima saída fica em destaque e as já feitas, esmaecidas. */
  agora?: { hoje: string; minutos: number } | null;
}) {
  const [editando, setEditando] = useState(false);
  const [valores, setValores] = useState(dirigentes);
  const [valoresEncontro, setValoresEncontro] = useState(dirigentesEncontro);
  const nomeGrupo = (id: number | null | undefined) => grupos.find((g) => g.id === id)?.nome ?? null;
  const encontros = agruparEncontros(saidas);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const designaveis = saidas.filter((s) => !s.dirigente_fixo_id);
  const [aviso, setAviso] = useState<string | null>(null);
  const [designando, iniciarTerritorios] = useTransition();

  function designarSequencia() {
    setErro(null);
    setAviso(null);
    iniciarTerritorios(async () => {
      const r = await designarTerritoriosSemana(semana);
      if (r.ok) setAviso(r.mensagem ?? null);
      else setErro(r.mensagem);
    });
  }

  function salvar() {
    setErro(null);
    iniciar(async () => {
      const r = await salvarDirigentes(
        semana,
        designaveis.map((s) => ({
          saida_id: s.id,
          dirigente_id: valores[s.id] ?? null,
        })),
        encontros
          .filter((e) => e.encontroId && !e.saidas[0].encontro_dirigente_fixo_id)
          .map((e) => ({
            encontro_id: e.encontroId,
            dirigente_id: valoresEncontro[e.encontroId!] ?? null,
          })),
      );
      if (r.ok) setEditando(false);
      else setErro(r.mensagem);
    });
  }

  const dataDoEncontro = (e: (typeof encontros)[number]) => somarDias(semana, e.saidas[0].dia_semana - 1);
  const passada = (e: (typeof encontros)[number]) => {
    if (!agora) return false;
    const d = dataDoEncontro(e);
    const s0 = e.saidas[0];
    const fim = Number(s0.horario.slice(0, 2)) * 60 + Number(s0.horario.slice(3, 5)) + (s0.duracao_minutos ?? 120);
    return d < agora.hoje || (d === agora.hoje && fim < agora.minutos);
  };
  // A próxima saída só tem destaque na semana de hoje.
  const proximaChave =
    agora && semana <= agora.hoje && agora.hoje <= somarDias(semana, 6)
      ? (encontros.find((e) => !passada(e))?.chave ?? null)
      : null;

  function abrirEdicao() {
    setValores(dirigentes);
    setValoresEncontro(dirigentesEncontro);
    setEditando(true);
  }

  // Botões brancos, sem a borda verde escura.
  const BRANCO =
    "inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-base font-semibold text-slate-900 shadow-sm transition hover:bg-primaria-50 disabled:opacity-60";
  const PRIMARIO = "btn-primary h-12 gap-2 px-5 text-base";
  const podeTerritorios = podeDesignarTerritorio && saidas.length > 0;
  const podeDirigentes = podeEditar && designaveis.length > 0;

  // Desktop: todos os botões no topo. Celular e tablet: embaixo da lista (territórios em largura total; Dirigentes e Editar lado a lado).
  const botoes = (lugar: "topo" | "base") => {
    const topo = lugar === "topo";
    if (!podeTerritorios && !podeEditar) return null;
    return (
      <div className={topo ? "hidden flex-wrap items-center gap-3 lg:flex" : "flex flex-col gap-3 lg:hidden"}>
        {editando ? (
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={salvar} disabled={salvando} className={PRIMARIO}>
              {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              {salvando ? "Salvando…" : "Salvar"}
            </button>
            <button type="button" onClick={() => setEditando(false)} disabled={salvando} className={BRANCO}>
              Cancelar
            </button>
          </div>
        ) : (
          <>
            {podeTerritorios && (
              <button
                type="button"
                onClick={designarSequencia}
                disabled={designando}
                className={`${PRIMARIO} ${topo ? "" : "w-full"}`}
              >
                {designando ? <LoaderCircle className="size-4 animate-spin" /> : <MapPin className="size-4" />}
                Designar territórios da semana
              </button>
            )}
            <div className={topo ? "contents" : "grid grid-cols-2 gap-3"}>
              {podeDirigentes && (
                <button type="button" onClick={abrirEdicao} className={BRANCO}>
                  <User className="size-4 lg:hidden" />
                  <PencilLine className="hidden size-4 lg:block" />
                  <span className="lg:hidden">Dirigentes</span>
                  <span className="hidden lg:inline">Designar dirigentes</span>
                </button>
              )}
              {podeEditar && !varias && (
                <Link href="/campo/programacao" className={BRANCO}>
                  <Settings2 className="hidden size-4 lg:block" />
                  <PencilLine className="size-4 lg:hidden" />
                  <span className="lg:hidden">Editar</span>
                  <span className="hidden lg:inline">Editar programação</span>
                </Link>
              )}
            </div>
            {topo && podeEditar && !varias && (
              <Link href={`/designacoes/campo?semana=${semana}&semanas=4`} className={BRANCO}>
                <CalendarRange className="size-4" />
                Várias semanas
              </Link>
            )}
          </>
        )}
        {aviso && <p className="text-sm text-slate-600">{aviso}</p>}
        {erro && (
          <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
            <CircleAlert className="size-4 shrink-0" />
            {erro}
          </p>
        )}
      </div>
    );
  };

  // Destaque da próxima saída (tablet e desktop; no celular a própria lista já destaca).
  const encProxima = encontros.find((e) => e.chave === proximaChave);
  const sProxima = encProxima?.saidas[0];
  const dirigenteProxima = sProxima
    ? nomeDe(pessoas, dirigenteEfetivo(sProxima, dirigentes, dirigentesEncontro))
    : null;
  const infoProxima = sProxima ? territorios[sProxima.id] : undefined;
  const dataProxima = encProxima ? dataDoEncontro(encProxima) : "";
  const quandoProxima =
    agora && dataProxima === agora.hoje
      ? "HOJE"
      : agora && dataProxima === somarDias(agora.hoje, 1)
        ? "AMANHÃ"
        : dataProxima
          ? `${NOMES_DIAS[sProxima!.dia_semana].slice(0, 3).toUpperCase()} ${Number(dataProxima.slice(8, 10))}`
          : "";
  const hero =
    sProxima && !varias ? (
      <section className="rounded-3xl bg-primaria-600 p-6 text-white shadow-sm" aria-label="Próxima saída">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-sm font-semibold tracking-widest text-white/80 uppercase">
            Próxima saída · {quandoProxima}
          </p>
          <span className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">
            {ROTULO_LOCAL[localNaSemana(sProxima, semana)]}
          </span>
        </div>
        <p className="mt-3 flex flex-wrap items-baseline gap-x-3">
          <span className="text-5xl font-semibold tracking-tight tabular-nums">{horaCurta(sProxima.horario)}</span>
          <span className="text-lg font-medium text-white/90">Saída de campo</span>
        </p>
        <div className="mt-4 space-y-1.5 text-base">
          <p className="flex items-center gap-2">
            <User className="size-4 shrink-0 text-white/80" />
            {dirigenteProxima ?? <span className="text-white/80">Dirigente a designar</span>}
          </p>
          <p className="flex items-center gap-2">
            <MapPin className="size-4 shrink-0 text-white/80" />
            {infoProxima ? (
              rotuloUnidade(infoProxima.territorio_numero, infoProxima.territorio_nome, infoProxima.divisao_nome)
            ) : (
              <span className="text-white/80">Território a designar</span>
            )}
          </p>
        </div>
        {(podeDirigentes || podeTerritorios) && !editando && (
          <div className="mt-5 grid grid-cols-2 gap-3">
            {podeDirigentes && (
              <button
                type="button"
                onClick={abrirEdicao}
                className="h-12 rounded-xl bg-white text-base font-semibold text-primaria-800 transition hover:bg-primaria-50"
              >
                Dirigente
              </button>
            )}
            {podeTerritorios && (
              <button
                type="button"
                onClick={designarSequencia}
                disabled={designando}
                className="h-12 rounded-xl bg-white text-base font-semibold text-primaria-800 transition hover:bg-primaria-50 disabled:opacity-60"
              >
                Território
              </button>
            )}
          </div>
        )}
      </section>
    ) : null;

  return (
    <div className="space-y-5">
      {botoes("topo")}
      {/* Um dia por linha: selo (SEG 16) e, ao lado, as saídas; a próxima em destaque e as já feitas esmaecidas. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-8">
        {hero && <div className="hidden sm:block lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1">{hero}</div>}
        <div className={`rounded-3xl lg:col-start-1 lg:row-start-1 ${editando ? "p-2 ring-2 ring-primaria-200" : ""}`}>
          {saidas.length === 0 ? (
            <p className="card px-5 py-8 text-center text-sm text-slate-500">
              {evento === "visita_superintendente"
                ? "Semana da visita do superintendente: as saídas normais estão anuladas e ainda não há programação de campo específica."
                : "Nenhuma saída de campo cadastrada."}
              {podeEditar
                ? ` Use “Editar programação de campo” para criar${evento === "visita_superintendente" ? " as saídas avulsas da semana" : ""}.`
                : ""}
            </p>
          ) : (
            <ul className="space-y-3">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => {
                const doDia = encontros.filter((e) => e.saidas[0].dia_semana === n);
                const data = somarDias(semana, n - 1);
                return (
                  <li key={n} className="flex items-start gap-3">
                    <SeloDia
                      dia={n}
                      numero={Number(data.slice(8, 10))}
                      destaque={doDia.some((e) => e.chave === proximaChave)}
                      ativo={doDia.length > 0}
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      {doDia.length === 0 ? (
                        <p className="py-3 text-base text-slate-500">Sem programação</p>
                      ) : (
                        doDia.map((enc) => {
                          const varios = enc.saidas.length > 1;
                          const primeira = enc.saidas[0];
                          const fixoEncontro = primeira.encontro_dirigente_fixo_id ?? null;
                          const doEncontro =
                            fixoEncontro ?? (enc.encontroId ? (dirigentesEncontro[enc.encontroId] ?? null) : null);
                          const cabecalho = (
                            <span className="text-sm">
                              <span className="flex flex-wrap items-baseline gap-x-2">
                                <span className="text-lg font-semibold tabular-nums text-slate-900">
                                  {horaCurta(primeira.horario)}
                                </span>
                                <span className="text-sm text-slate-700">Saída de campo</span>
                              </span>
                              <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                                {dataDoEncontro(enc) === agora?.hoje && (
                                  <span className="rounded-full bg-primaria-600 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white">
                                    HOJE
                                  </span>
                                )}
                                <span className="rounded-full bg-primaria-100 px-2 py-0.5 text-xs font-semibold text-primaria-800">
                                  {ROTULO_LOCAL[localNaSemana(primeira, semana)]}
                                </span>
                                {primeira.data && (
                                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                                    {primeira.visita ? "Visita · " : ""}Avulsa
                                    {primeira.descricao ? ` · ${primeira.descricao}` : ""}
                                  </span>
                                )}
                                {primeira.local === "alternado" && (
                                  <span className="inline-flex items-center gap-1 text-slate-400">
                                    <Repeat className="size-3" />
                                    alterna toda semana
                                  </span>
                                )}
                              </span>
                            </span>
                          );
                          return (
                            <LinhaMarcavel
                              como="div"
                              key={enc.chave}
                              className={`rounded-2xl bg-white p-3.5 shadow-sm ${
                                enc.chave === proximaChave
                                  ? "border-2 border-primaria-600"
                                  : "border border-transparent"
                              } ${passada(enc) ? "opacity-55" : ""}`}
                            >
                              {varios && (
                                <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                                  {cabecalho}
                                  {editando && !fixoEncontro && enc.encontroId ? (
                                    <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                                      Dirigente da saída
                                      <EscolherPessoa
                                        pessoas={pessoas}
                                        regra="dirigente_campo"
                                        valor={valoresEncontro[enc.encontroId] ?? null}
                                        aoMudar={(id) =>
                                          setValoresEncontro((v) => ({
                                            ...v,
                                            [enc.encontroId!]: id,
                                          }))
                                        }
                                        rotulo={`Dirigente da saída: ${rotuloDia(semana, primeira.dia_semana)} ${horaCurta(primeira.horario)}`}
                                        className="w-full sm:w-64"
                                      />
                                    </label>
                                  ) : (
                                    <span className="text-sm text-slate-600">
                                      Dirigente da saída:{" "}
                                      <span className={doEncontro ? "font-medium text-slate-900" : "text-slate-400"}>
                                        {nomeDe(pessoas, doEncontro) ?? "a designar"}
                                      </span>
                                      {fixoEncontro && <span className="ml-1 text-xs text-slate-500">(fixo)</span>}
                                    </span>
                                  )}
                                </div>
                              )}
                              <ul className={varios ? "space-y-2 border-l-2 border-primaria-100 pl-3" : ""}>
                                {enc.saidas.map((s) => {
                                  const local = localNaSemana(s, semana);
                                  const fixo = s.dirigente_fixo_id;
                                  const atual = dirigenteEfetivo(s, dirigentes, dirigentesEncontro);
                                  const herdado = !fixo && !dirigentes[s.id] && atual !== null;
                                  const grupo = nomeGrupo(s.grupo_id);
                                  return (
                                    <li
                                      key={s.id}
                                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
                                    >
                                      {varios ? (
                                        <span className="text-sm font-medium text-slate-900">{grupo ?? "Grupo"}</span>
                                      ) : (
                                        <span className="text-sm">
                                          {cabecalho}
                                          {grupo && (
                                            <span className="mt-0.5 block text-xs text-primaria-700">{grupo}</span>
                                          )}
                                        </span>
                                      )}
                                      {editando && !fixo ? (
                                        <EscolherPessoa
                                          pessoas={pessoas}
                                          regra="dirigente_campo"
                                          valor={valores[s.id] ?? null}
                                          aoMudar={(id) =>
                                            setValores((v) => ({
                                              ...v,
                                              [s.id]: id,
                                            }))
                                          }
                                          rotulo={`Dirigente: ${grupo ? grupo + ", " : ""}${rotuloDia(semana, s.dia_semana)} ${horaCurta(s.horario)}`}
                                          vazio={
                                            s.encontro_id
                                              ? `Mesmo da saída${(valoresEncontro[s.encontro_id] ?? fixoEncontro) ? ` (${nomeDe(pessoas, valoresEncontro[s.encontro_id] ?? fixoEncontro)})` : ""}`
                                              : "A designar"
                                          }
                                          className="w-full sm:w-64"
                                        />
                                      ) : (
                                        <span
                                          className={`text-sm ${atual ? "font-medium text-slate-900" : "text-slate-400"}`}
                                        >
                                          {nomeDe(pessoas, atual) ?? "A designar"}
                                          {fixo && (
                                            <span className="block text-right text-xs font-normal text-slate-500">
                                              dirigente fixo
                                            </span>
                                          )}
                                          {herdado && (
                                            <span className="block text-right text-xs font-normal text-slate-500">
                                              como o da saída
                                            </span>
                                          )}
                                        </span>
                                      )}
                                      <CampoTerritorio
                                        semana={semana}
                                        saidaId={s.id}
                                        local={local}
                                        info={territorios[s.id]}
                                        opcoes={opcoesTerritorio}
                                        podeDesignar={podeDesignarTerritorio}
                                        souDirigente={
                                          minhaPessoa !== null &&
                                          atual === minhaPessoa &&
                                          (semana === semanaAtual() || semana === deslocarSemana(semanaAtual(), -1))
                                        }
                                      />
                                    </li>
                                  );
                                })}
                              </ul>
                            </LinhaMarcavel>
                          );
                        })
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {anuladas.length > 0 && (
        <section className="card overflow-hidden">
          <ul
            className="space-y-1 bg-slate-50/60 px-4 py-3 text-sm text-slate-500 sm:px-5"
            aria-label="Saídas anuladas"
          >
            {anuladas.map(({ saida: x, motivo }) => (
              <li key={x.id} className="flex items-center gap-2">
                <CalendarOff className="size-4 shrink-0" />
                <span className="line-through">
                  {NOMES_DIAS[x.dia_semana]} · {horaCurta(x.horario)}
                </span>
                <span>anulada: {motivo.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {botoes("base")}
    </div>
  );
}
