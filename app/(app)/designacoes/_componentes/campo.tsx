"use client";

import { useState, useTransition } from "react";
import { CalendarOff, CircleAlert, LoaderCircle, MapPin, PencilLine, Plus, Repeat, Save, Settings2, Trash2, UserRound } from "lucide-react";
import {
  agruparEncontros,
  dirigenteEfetivo,
  horaCurta,
  localNaSemana,
  ROTULO_LOCAL,
  type Local,
  type Saida,
} from "@/lib/designacoes/campo";
import { deslocarSemana, NOMES_DIAS, rotuloDia, semanaAtual } from "@/lib/designacoes/semana";
import type { TerritorioDaSaida, TerritorioOpcao } from "@/lib/territorios/tipos";
import type { Evento, PessoaDesignavel } from "@/lib/designacoes/tipos";
import { CampoData } from "../../_visao/campo-data";
import { designarTerritoriosSemana, excluirSaida, salvarDirigentes, salvarSaida, type SaidaEnviada } from "../actions";
import { CampoTerritorio } from "./campo-territorio";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";

// Reuniões de campo da semana: cada saída (dia, horário, urbano ou rural) e
// o dirigente — um irmão batizado. Saídas com dirigente fixo não precisam de
// designação. "Gerenciar saídas" (quem edita) cria e altera as saídas fixas.

export function Campo({
  semana,
  saidas,
  todasSaidas,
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
}: {
  semana: string;
  /** Saídas que valem nesta semana (fixas e avulsas, sem as anuladas por evento). */
  saidas: Saida[];
  /** Todas as saídas cadastradas (para gerenciar). */
  todasSaidas: Saida[];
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
}) {
  const [editando, setEditando] = useState(false);
  const [gerenciando, setGerenciando] = useState(false);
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
        designaveis.map((s) => ({ saida_id: s.id, dirigente_id: valores[s.id] ?? null })),
        encontros
          .filter((e) => e.encontroId && !e.saidas[0].encontro_dirigente_fixo_id)
          .map((e) => ({ encontro_id: e.encontroId, dirigente_id: valoresEncontro[e.encontroId!] ?? null })),
      );
      if (r.ok) setEditando(false);
      else setErro(r.mensagem);
    });
  }

  return (
    <div className="space-y-5">
      <section className={`card overflow-hidden ${editando ? "ring-2 ring-primaria-200" : ""}`}>
        {saidas.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">
            {evento === "visita_superintendente"
              ? "Semana da visita do superintendente: as saídas normais estão anuladas e ainda não há programação de campo específica."
              : "Nenhuma saída de campo cadastrada."}
            {podeEditar ? ` Use “Gerenciar saídas” para criar${evento === "visita_superintendente" ? " as saídas avulsas da semana" : ""}.` : ""}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {encontros.map((enc) => {
              const varios = enc.saidas.length > 1;
              const primeira = enc.saidas[0];
              const fixoEncontro = primeira.encontro_dirigente_fixo_id ?? null;
              const doEncontro = fixoEncontro ?? (enc.encontroId ? (dirigentesEncontro[enc.encontroId] ?? null) : null);
              const cabecalho = (
                <span className="text-sm">
                  <span className="font-medium text-slate-900">
                    {rotuloDia(semana, primeira.dia_semana)} · {horaCurta(primeira.horario)}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    {primeira.data && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                        Avulsa{primeira.descricao ? ` · ${primeira.descricao}` : ""}
                      </span>
                    )}
                    <span className="flex items-center gap-1.5 text-sm">
                      <MapPin className="size-3.5" />
                      {ROTULO_LOCAL[localNaSemana(primeira, semana)]}
                    </span>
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
                <li key={enc.chave} className="px-4 py-3 sm:px-5">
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
                            aoMudar={(id) => setValoresEncontro((v) => ({ ...v, [enc.encontroId!]: id }))}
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
                        <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                          {varios ? (
                            <span className="text-sm font-medium text-slate-900">{grupo ?? "Grupo"}</span>
                          ) : (
                            <span className="text-sm">
                              {cabecalho}
                              {grupo && <span className="mt-0.5 block text-xs text-primaria-700">{grupo}</span>}
                            </span>
                          )}
                          {editando && !fixo ? (
                            <EscolherPessoa
                              pessoas={pessoas}
                              regra="dirigente_campo"
                              valor={valores[s.id] ?? null}
                              aoMudar={(id) => setValores((v) => ({ ...v, [s.id]: id }))}
                              rotulo={`Dirigente: ${grupo ? grupo + ", " : ""}${rotuloDia(semana, s.dia_semana)} ${horaCurta(s.horario)}`}
                              vazio={
                                s.encontro_id
                                  ? `Mesmo da saída${(valoresEncontro[s.encontro_id] ?? fixoEncontro) ? ` (${nomeDe(pessoas, valoresEncontro[s.encontro_id] ?? fixoEncontro)})` : ""}`
                                  : "A designar"
                              }
                              className="w-full sm:w-64"
                            />
                          ) : (
                            <span className={`text-sm ${atual ? "font-medium text-slate-900" : "text-slate-400"}`}>
                              {nomeDe(pessoas, atual) ?? "A designar"}
                              {fixo && <span className="block text-right text-xs font-normal text-slate-500">dirigente fixo</span>}
                              {herdado && <span className="block text-right text-xs font-normal text-slate-500">como o da saída</span>}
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
                </li>
              );
            })}
          </ul>
        )}

        {anuladas.length > 0 && (
          <ul className="space-y-1 border-t border-slate-100 bg-slate-50/60 px-4 py-3 text-sm text-slate-500 sm:px-5" aria-label="Saídas anuladas">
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
        )}

        {podeDesignarTerritorio && saidas.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
            <button type="button" onClick={designarSequencia} disabled={designando} className="btn-secondary">
              {designando ? <LoaderCircle className="size-4 animate-spin" /> : <MapPin className="size-4" />}
              Designar territórios da semana
            </button>
            {aviso && <p className="text-sm text-slate-600">{aviso}</p>}
          </div>
        )}

        {podeEditar && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
            {editando ? (
              <>
                <button type="button" onClick={salvar} disabled={salvando} className="btn-primary">
                  {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
                  {salvando ? "Salvando…" : "Salvar"}
                </button>
                <button type="button" onClick={() => setEditando(false)} disabled={salvando} className="btn-secondary">
                  Cancelar
                </button>
              </>
            ) : (
              <>
                {designaveis.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setValores(dirigentes);
                      setValoresEncontro(dirigentesEncontro);
                      setEditando(true);
                    }}
                    className="btn-secondary"
                  >
                    <PencilLine className="size-4" />
                    Designar dirigentes
                  </button>
                )}
                {!varias && (
                  <button type="button" onClick={() => setGerenciando((g) => !g)} className="btn-secondary">
                    <Settings2 className="size-4" />
                    Gerenciar saídas
                  </button>
                )}
              </>
            )}
            {erro && (
              <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
                <CircleAlert className="size-4 shrink-0" />
                {erro}
              </p>
            )}
          </div>
        )}
      </section>

      {podeEditar && gerenciando && <GerenciarSaidas semana={semana} saidas={todasSaidas} grupos={grupos} pessoas={pessoas} />}
    </div>
  );
}

const vazia = (semana: string): SaidaEnviada => ({
  grupos: [],
  dia_semana: 6,
  horario: "08:30",
  duracao_minutos: 120,
  local: "urbano",
  alternancia_inicio: semana,
  alternancia_local: "urbano",
  dirigente_fixo_id: null,
  data: null,
  descricao: null,
});

/** Saídas fixas: criar, alterar e excluir. */
function GerenciarSaidas({
  semana,
  saidas,
  grupos,
  pessoas,
}: {
  semana: string;
  saidas: Saida[];
  grupos: { id: number; nome: string }[];
  pessoas: PessoaDesignavel[];
}) {
  const [form, setForm] = useState<SaidaEnviada | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function editar(s: Saida) {
    setErro(null);
    const irmas = s.encontro_id ? saidas.filter((x) => x.encontro_id === s.encontro_id) : [s];
    setForm({
      id: s.id,
      grupos: irmas.flatMap((x) => (x.grupo_id ? [x.grupo_id] : [])),
      dia_semana: s.dia_semana,
      horario: horaCurta(s.horario),
      duracao_minutos: s.duracao_minutos ?? 120,
      local: s.local,
      // Na alternada, o formulário pergunta o local desta semana.
      alternancia_inicio: semana,
      alternancia_local: s.local === "alternado" ? localNaSemana(s, semana) : "urbano",
      dirigente_fixo_id: s.encontro_id ? (s.encontro_dirigente_fixo_id ?? null) : s.dirigente_fixo_id,
      data: s.data ?? null,
      descricao: s.descricao ?? null,
    });
  }

  const executar = (acao: () => Promise<{ ok: boolean; mensagem?: string }>) =>
    iniciar(async () => {
      setErro(null);
      const r = await acao();
      if (r.ok) setForm(null);
      else setErro(r.mensagem ?? "Não foi possível salvar.");
    });

  return (
    <section className="card space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Saídas de campo</h2>
        {!form && (
          <button type="button" onClick={() => setForm(vazia(semana))} className="btn-secondary py-1.5">
            <Plus className="size-4" />
            Nova saída
          </button>
        )}
      </div>

      {!form && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {saidas.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">Nenhuma saída cadastrada.</li>}
          {agruparEncontros([
            ...saidas.filter((x) => !x.data),
            ...saidas.filter((x) => x.data).sort((a, b) => (a.data ?? "").localeCompare(b.data ?? "")),
          ]).map((enc) => {
            const s = enc.saidas[0];
            const nomes = enc.saidas.flatMap((x) => {
              const n = grupos.find((g) => g.id === x.grupo_id)?.nome;
              return n ? [n] : [];
            });
            const fixoDaSaida = s.encontro_id ? s.encontro_dirigente_fixo_id : s.dirigente_fixo_id;
            return (
              <li key={enc.chave} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span>
                  <span className="font-medium">
                    {s.data ? `${s.data.split("-").reverse().join("/")} · ` : ""}
                    {NOMES_DIAS[s.dia_semana]} · {horaCurta(s.horario)}
                  </span>{" "}
                  {s.data && (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                      Avulsa{s.descricao ? ` · ${s.descricao}` : ""}
                    </span>
                  )}{" "}
                  <span className="text-slate-500">
                    · {s.local === "alternado" ? "Urbano e rural, alternando" : ROTULO_LOCAL[s.local]}
                  </span>
                  {nomes.length > 0 && (
                    <span className="block text-xs text-primaria-700">
                      {nomes.length > 1 ? "Grupos" : "Grupo"}: {nomes.join(", ")}
                    </span>
                  )}
                  {fixoDaSaida && (
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      <UserRound className="size-3" />
                      Dirigente fixo: {nomeDe(pessoas, fixoDaSaida)}
                    </span>
                  )}
                </span>
                <span className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => editar(s)}
                    aria-label="Alterar saída"
                    className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  >
                    <PencilLine className="size-4" />
                  </button>
                  <button
                    type="button"
                    disabled={salvando}
                    onClick={() => {
                      const quais = enc.saidas.length > 1 ? `a saída de ${NOMES_DIAS[s.dia_semana].toLowerCase()} às ${horaCurta(s.horario)} (de todos os grupos)` : `a saída de ${NOMES_DIAS[s.dia_semana].toLowerCase()} às ${horaCurta(s.horario)}`;
                      if (confirm(`Excluir ${quais}?`)) {
                        executar(async () => {
                          for (const x of enc.saidas) {
                            const resposta = await excluirSaida(x.id);
                            if (!resposta.ok) return resposta;
                          }
                          return { ok: true };
                        });
                      }
                    }}
                    aria-label="Excluir saída"
                    className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {form && (
        <div className="space-y-4 rounded-xl border border-primaria-200 p-4">
          <div className="flex w-fit flex-wrap rounded-lg border border-slate-200 p-0.5 text-sm" role="group" aria-label="Tipo de saída">
            {([false, true] as const).map((avulsa) => (
              <button
                key={String(avulsa)}
                type="button"
                aria-pressed={(form.data !== null && form.data !== undefined) === avulsa}
                onClick={() =>
                  setForm({
                    ...form,
                    data: avulsa ? (form.data ?? "") : null,
                    descricao: avulsa ? form.descricao : null,
                    local: avulsa && form.local === "alternado" ? "urbano" : form.local,
                  })
                }
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  (form.data !== null && form.data !== undefined) === avulsa ? "bg-primaria-600 text-white" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {avulsa ? "Avulsa (uma data)" : "Fixa, toda semana"}
              </button>
            ))}
          </div>
          {(form.data !== null && form.data !== undefined) && (
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoData
                id="saida-data"
                name="data"
                rotulo="Data da saída"
                valorInicial={form.data || null}
                permitirFuturo
                semDica
                aoMudar={(iso) => setForm((f) => (f ? { ...f, data: iso ?? "" } : f))}
              />
              <label className="space-y-1.5">
                <span className="label">
                  Motivo <span className="font-normal text-slate-400">(opcional)</span>
                </span>
                <input
                  value={form.descricao ?? ""}
                  onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                  maxLength={80}
                  placeholder="Feriado, visita do superintendente…"
                  className="input px-2.5 py-1.5"
                />
              </label>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            {!(form.data !== null && form.data !== undefined) && (
              <label className="space-y-1.5">
                <span className="label">Dia</span>
              <select
                value={form.dia_semana}
                onChange={(e) => setForm({ ...form, dia_semana: Number(e.target.value) })}
                className="input px-2.5 py-1.5"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <option key={d} value={d}>
                    {NOMES_DIAS[d]}
                  </option>
                ))}
              </select>
            </label>
            )}
            <label className="space-y-1.5">
              <span className="label">Horário da saída</span>
              <input
                type="time"
                value={form.horario}
                onChange={(e) => setForm({ ...form, horario: e.target.value })}
                className="input px-2.5 py-1.5"
              />
            </label>
            <label className="space-y-1.5">
              <span className="label">Duração</span>
              <select
                value={form.duracao_minutos}
                onChange={(e) => setForm({ ...form, duracao_minutos: Number(e.target.value) })}
                className="input px-2.5 py-1.5"
              >
                {[60, 90, 120, 150, 180, 240].map((m) => (
                  <option key={m} value={m}>
                    {m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`}
                  </option>
                ))}
                {![60, 90, 120, 150, 180, 240].includes(form.duracao_minutos) && (
                  <option value={form.duracao_minutos}>{form.duracao_minutos} min</option>
                )}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="label">Local de pregação</span>
              <select
                value={form.local}
                onChange={(e) => setForm({ ...form, local: e.target.value as SaidaEnviada["local"] })}
                className="input px-2.5 py-1.5"
              >
                <option value="urbano">Urbano</option>
                <option value="rural">Rural</option>
                {!form.data && <option value="alternado">Alternado (urbano e rural)</option>}
              </select>
            </label>
          </div>
          {form.local === "alternado" && (
            <label className="block space-y-1.5">
              <span className="label">Nesta semana o local é</span>
              <select
                value={form.alternancia_local ?? "urbano"}
                onChange={(e) => setForm({ ...form, alternancia_inicio: semana, alternancia_local: e.target.value as Local })}
                className="input px-2.5 py-1.5 sm:w-64"
              >
                <option value="urbano">Urbano (na semana seguinte, rural)</option>
                <option value="rural">Rural (na semana seguinte, urbano)</option>
              </select>
            </label>
          )}
          {grupos.length > 0 && (
            <div className="space-y-1.5">
              <span className="label">
                Grupos de campo <span className="font-normal text-slate-400">(opcional)</span>
              </span>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Grupos de campo da saída">
                {grupos.map((g) => {
                  const marcado = (form.grupos ?? []).includes(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={marcado}
                      onClick={() =>
                        setForm({
                          ...form,
                          grupos: marcado ? (form.grupos ?? []).filter((x) => x !== g.id) : [...(form.grupos ?? []), g.id],
                        })
                      }
                      className={`rounded-full border px-3 py-1 text-sm font-medium transition ${
                        marcado ? "border-primaria-600 bg-primaria-50 text-primaria-800" : "border-slate-200 bg-white text-slate-600 hover:border-primaria-300"
                      }`}
                    >
                      {g.nome}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">
                Sem grupo: a congregação toda. Vários grupos: é a mesma saída, e cada grupo tem o seu dirigente e o seu território.
              </p>
            </div>
          )}
          <label className="block space-y-1.5">
            <span className="label">
              {(form.grupos ?? []).length > 1 ? "Dirigente da saída (fixo)" : "Dirigente fixo"}{" "}
              <span className="font-normal text-slate-400">(opcional)</span>
            </span>
            <EscolherPessoa
              pessoas={pessoas}
              regra="dirigente_campo"
              valor={form.dirigente_fixo_id}
              aoMudar={(id) => setForm({ ...form, dirigente_fixo_id: id })}
              rotulo="Dirigente fixo"
              vazio="Sem dirigente fixo (designar por semana)"
              className="sm:w-80"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={salvando} onClick={() => executar(() => salvarSaida(form))} className="btn-primary">
              {salvando ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
              Salvar saída
            </button>
            <button type="button" disabled={salvando} onClick={() => setForm(null)} className="btn-secondary">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {erro && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </section>
  );
}
