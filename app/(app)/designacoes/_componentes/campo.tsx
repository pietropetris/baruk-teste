"use client";

import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, MapPin, PencilLine, Plus, Repeat, Save, Settings2, Trash2, UserRound } from "lucide-react";
import { horaCurta, localNaSemana, ROTULO_LOCAL, type Local, type Saida } from "@/lib/designacoes/campo";
import { deslocarSemana, NOMES_DIAS, rotuloDia, semanaAtual } from "@/lib/designacoes/semana";
import type { TerritorioDaSaida, TerritorioOpcao } from "@/lib/territorios/tipos";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { designarTerritoriosSemana, excluirSaida, salvarDirigentes, salvarSaida, type SaidaEnviada } from "../actions";
import { CampoTerritorio } from "./campo-territorio";
import { EscolherPessoa, nomeDe } from "./escolher-pessoa";

// Reuniões de campo da semana: cada saída (dia, horário, urbano ou rural) e
// o dirigente — um irmão batizado. Saídas com dirigente fixo não precisam de
// designação. "Gerenciar saídas" (quem edita) cria e altera as saídas fixas.

export function Campo({
  semana,
  saidas,
  dirigentes,
  pessoas,
  podeEditar,
  territorios,
  opcoesTerritorio,
  podeDesignarTerritorio,
  minhaPessoa,
  varias = false,
}: {
  semana: string;
  saidas: Saida[];
  /** Dirigente da semana por saída. */
  dirigentes: Record<number, string | null>;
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
            Nenhuma saída de campo cadastrada.{podeEditar ? " Use “Gerenciar saídas” para criar." : ""}
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {saidas.map((s) => {
              const local = localNaSemana(s, semana);
              const fixo = s.dirigente_fixo_id;
              const atual = fixo ?? dirigentes[s.id] ?? null;
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
                  <span className="text-sm">
                    <span className="font-medium text-slate-900">
                      {rotuloDia(semana, s.dia_semana)} · {horaCurta(s.horario)}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-slate-500">
                      <MapPin className="size-3.5" />
                      {ROTULO_LOCAL[local]}
                      {s.local === "alternado" && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                          <Repeat className="size-3" />
                          alterna toda semana
                        </span>
                      )}
                    </span>
                  </span>
                  {editando && !fixo ? (
                    <EscolherPessoa
                      pessoas={pessoas}
                      regra="dirigente_campo"
                      valor={valores[s.id] ?? null}
                      aoMudar={(id) => setValores((v) => ({ ...v, [s.id]: id }))}
                      rotulo={`Dirigente: ${rotuloDia(semana, s.dia_semana)} ${horaCurta(s.horario)}`}
                      className="w-full sm:w-64"
                    />
                  ) : (
                    <span className={`text-sm ${atual ? "font-medium text-slate-900" : "text-slate-400"}`}>
                      {nomeDe(pessoas, atual) ?? "A designar"}
                      {fixo && <span className="block text-right text-xs font-normal text-slate-500">dirigente fixo</span>}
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

      {podeEditar && gerenciando && <GerenciarSaidas semana={semana} saidas={saidas} pessoas={pessoas} />}
    </div>
  );
}

const vazia = (semana: string): SaidaEnviada => ({
  dia_semana: 6,
  horario: "08:30",
  local: "urbano",
  alternancia_inicio: semana,
  alternancia_local: "urbano",
  dirigente_fixo_id: null,
});

/** Saídas fixas: criar, alterar e excluir. */
function GerenciarSaidas({ semana, saidas, pessoas }: { semana: string; saidas: Saida[]; pessoas: PessoaDesignavel[] }) {
  const [form, setForm] = useState<SaidaEnviada | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function editar(s: Saida) {
    setErro(null);
    setForm({
      id: s.id,
      dia_semana: s.dia_semana,
      horario: horaCurta(s.horario),
      local: s.local,
      // Na alternada, o formulário pergunta o local desta semana.
      alternancia_inicio: semana,
      alternancia_local: s.local === "alternado" ? localNaSemana(s, semana) : "urbano",
      dirigente_fixo_id: s.dirigente_fixo_id,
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
          {saidas.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span>
                <span className="font-medium">
                  {NOMES_DIAS[s.dia_semana]} · {horaCurta(s.horario)}
                </span>{" "}
                <span className="text-slate-500">
                  · {s.local === "alternado" ? "Urbano e rural, alternando" : ROTULO_LOCAL[s.local]}
                </span>
                {s.dirigente_fixo_id && (
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <UserRound className="size-3" />
                    Dirigente fixo: {nomeDe(pessoas, s.dirigente_fixo_id)}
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
                    if (confirm(`Excluir a saída de ${NOMES_DIAS[s.dia_semana].toLowerCase()} às ${horaCurta(s.horario)}?`)) {
                      executar(() => excluirSaida(s.id));
                    }
                  }}
                  aria-label="Excluir saída"
                  className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="size-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {form && (
        <div className="space-y-4 rounded-xl border border-primaria-200 p-4">
          <div className="grid gap-4 sm:grid-cols-3">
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
              <span className="label">Local de pregação</span>
              <select
                value={form.local}
                onChange={(e) => setForm({ ...form, local: e.target.value as SaidaEnviada["local"] })}
                className="input px-2.5 py-1.5"
              >
                <option value="urbano">Urbano</option>
                <option value="rural">Rural</option>
                <option value="alternado">Alternado (urbano e rural)</option>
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
          <label className="block space-y-1.5">
            <span className="label">
              Dirigente fixo <span className="font-normal text-slate-400">(opcional)</span>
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
