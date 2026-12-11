"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, PencilLine, Info, Plus, Trash2, Wrench, X } from "lucide-react";
import {
  FERRAMENTAS,
  ROTULO_FERRAMENTA,
  type Equipamento,
  type PermissoesTP,
  type TipoFerramenta,
} from "@/lib/tp/tipos";
import { definirStatus, excluirEquipamento, salvarEquipamento } from "../actions";

type Grupo = { id: number; nome: string };

const BOTAO =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 transition hover:bg-primaria-50 disabled:opacity-60";

/** Carrinhos, displays e mesas: cadastro (superintendente de serviço) e status (também o servo de territórios). */
export function Equipamentos({
  equipamentos,
  grupos,
  perm,
}: {
  equipamentos: Equipamento[];
  grupos: Grupo[];
  perm: PermissoesTP;
}) {
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [trabalhando, iniciar] = useTransition();
  const [novo, setNovo] = useState<{
    tipo: TipoFerramenta;
    nome: string;
    grupo: number | null;
  } | null>(null);
  const [editando, setEditando] = useState<{
    id: string;
    tipo: TipoFerramenta;
    nome: string;
    grupo: number | null;
  } | null>(null);
  const [manutencao, setManutencao] = useState<{
    id: string;
    motivo: string;
  } | null>(null);
  const nomeGrupo = (id: number | null) => grupos.find((g) => g.id === id)?.nome ?? null;

  function executar(acao: () => Promise<{ ok: boolean; mensagem?: string; aviso?: string }>, aoOk?: () => void) {
    setAviso(null);
    iniciar(async () => {
      const r = await acao();
      if (r.ok) {
        aoOk?.();
        if (r.aviso) setAviso({ ok: false, texto: r.aviso });
      } else
        setAviso({
          ok: false,
          texto: r.mensagem ?? "Não foi possível salvar.",
        });
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        {FERRAMENTAS.map((t) => {
          const { plural, icone: Icone } = ROTULO_FERRAMENTA[t];
          const lista = equipamentos.filter((e) => e.tipo === t);
          const ok = lista.filter((e) => e.status === "disponivel").length;
          const pct = lista.length === 0 ? 0 : Math.round((ok / lista.length) * 100);
          const manut = lista.length - ok;
          return (
            <div key={t} className="rounded-2xl bg-white p-3 shadow-sm sm:p-5">
              <p className="flex items-center gap-3 text-base font-semibold text-slate-900">
                <span className="flex size-6 items-center justify-center text-primaria-700 sm:size-10 sm:rounded-xl sm:bg-primaria-100">
                  <Icone className="size-5" />
                </span>
                <span className="hidden sm:inline">{plural}</span>
              </p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2 sm:mt-3">
                <span className="text-3xl font-bold tabular-nums text-slate-900 sm:text-4xl">{ok}</span>
                <span className="hidden text-sm text-slate-500 sm:inline">
                  disponíveis de {lista.length}
                  {manut > 0 ? ` · ${manut} em manutenção` : ""}
                </span>
              </p>
              <p className="text-xs font-semibold text-slate-700 sm:hidden">{plural}</p>
              <p className="text-xs text-slate-500 sm:hidden">de {lista.length}</p>
              <div className="mt-3 hidden h-2 overflow-hidden rounded-full bg-slate-200 sm:block" role="presentation">
                <div className="h-full rounded-full bg-primaria-600" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {aviso && (
        <p
          role="alert"
          className={`flex items-start gap-1.5 text-sm ${aviso.ok ? "text-primaria-700" : "text-red-700"}`}
        >
          {aviso.ok ? (
            <CircleCheck className="mt-0.5 size-4 shrink-0" />
          ) : (
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
          )}
          {aviso.texto}
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        {FERRAMENTAS.map((t) => {
          const { plural, singular, icone: Icone } = ROTULO_FERRAMENTA[t];
          const lista = equipamentos.filter((e) => e.tipo === t);
          const botaoNovo =
            perm.cadastrar && novo?.tipo !== t ? (
              <button
                type="button"
                onClick={() =>
                  setNovo({
                    tipo: t,
                    nome: `${singular} ${lista.length + 1}`,
                    grupo: null,
                  })
                }
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-primaria-700 bg-white px-5 text-sm font-semibold text-primaria-900 transition hover:bg-primaria-50"
              >
                <Plus className="size-4" />
                Cadastrar {singular.toLowerCase()}
              </button>
            ) : null;
          return (
            <section key={t} className="space-y-4 rounded-2xl bg-white p-4 shadow-sm" aria-label={plural}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-3 text-lg font-bold text-slate-900">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-primaria-100 text-primaria-700">
                    <Icone className="size-5" />
                  </span>
                  {plural}
                </h2>
                <span className="rounded-md bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  {lista.length} {lista.length === 1 ? "cadastrado" : "cadastrados"}
                </span>
              </div>

              {novo?.tipo === t && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-3">
                  <label className="block space-y-1">
                    <span className="label">Nome ou número</span>
                    <input
                      value={novo.nome}
                      onChange={(e) => setNovo({ ...novo, nome: e.target.value })}
                      maxLength={40}
                      className="input px-2.5 py-1.5"
                    />
                  </label>
                  {grupos.length > 0 && (
                    <label className="block space-y-1">
                      <span className="label">Grupo (opcional)</span>
                      <select
                        value={novo.grupo ?? ""}
                        onChange={(e) =>
                          setNovo({
                            ...novo,
                            grupo: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className="input px-2.5 py-1.5"
                      >
                        <option value="">Congregação toda</option>
                        {grupos.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.nome}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={trabalhando}
                      onClick={() =>
                        executar(
                          () =>
                            salvarEquipamento({
                              tipo: novo.tipo,
                              nome: novo.nome,
                              grupo: novo.grupo,
                            }),
                          () => setNovo(null),
                        )
                      }
                      className="btn-primary"
                    >
                      {trabalhando ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
                      Adicionar
                    </button>
                    <button type="button" onClick={() => setNovo(null)} className={BOTAO}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {lista.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-400 px-4 py-6 text-center">
                  <div>
                    <p className="font-bold text-slate-900">Nenhum cadastrado</p>
                    <p className="text-sm text-slate-500">O superintendente de serviço cadastra.</p>
                  </div>
                  {botaoNovo}
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-slate-200">
                    {lista.map((e) => {
                      const emManutencao = e.status === "manutencao";
                      return (
                        <li key={e.id} className="space-y-2 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {editando?.id === e.id ? (
                              <span className="flex flex-wrap items-center gap-2">
                                <input
                                  value={editando.nome}
                                  onChange={(ev) =>
                                    setEditando({
                                      ...editando,
                                      nome: ev.target.value,
                                    })
                                  }
                                  maxLength={40}
                                  className="input w-44 px-2.5 py-1.5"
                                  aria-label="Nome"
                                />
                                {grupos.length > 0 && (
                                  <select
                                    value={editando.grupo ?? ""}
                                    onChange={(ev) =>
                                      setEditando({
                                        ...editando,
                                        grupo: ev.target.value ? Number(ev.target.value) : null,
                                      })
                                    }
                                    className="input w-40 px-2.5 py-1.5"
                                    aria-label="Grupo"
                                  >
                                    <option value="">Congregação toda</option>
                                    {grupos.map((g) => (
                                      <option key={g.id} value={g.id}>
                                        {g.nome}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <button
                                  type="button"
                                  disabled={trabalhando}
                                  onClick={() =>
                                    executar(
                                      () =>
                                        salvarEquipamento({
                                          id: editando.id,
                                          tipo: editando.tipo,
                                          nome: editando.nome,
                                          grupo: editando.grupo,
                                        }),
                                      () => setEditando(null),
                                    )
                                  }
                                  className="btn-primary py-1 text-sm"
                                >
                                  Salvar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditando(null)}
                                  aria-label="Cancelar"
                                  className="rounded p-1 text-slate-400 hover:text-slate-700"
                                >
                                  <X className="size-4" />
                                </button>
                              </span>
                            ) : (
                              <span className="text-sm">
                                <span className="font-medium text-slate-900">{e.nome}</span>
                                {nomeGrupo(e.grupo_id) && (
                                  <span className="ml-2 text-xs text-primaria-700">{nomeGrupo(e.grupo_id)}</span>
                                )}
                              </span>
                            )}
                            <span className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                  emManutencao ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {emManutencao ? "Em manutenção" : "Disponível"}
                              </span>
                              {perm.equipamentos &&
                                (emManutencao ? (
                                  <button
                                    type="button"
                                    disabled={trabalhando}
                                    onClick={() => executar(() => definirStatus(e.id, "disponivel", ""))}
                                    className={BOTAO}
                                  >
                                    Voltou a funcionar
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setManutencao({ id: e.id, motivo: "" })}
                                    className={BOTAO}
                                  >
                                    <Wrench className="size-4" />
                                    Em manutenção
                                  </button>
                                ))}
                              {perm.cadastrar && editando?.id !== e.id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditando({
                                        id: e.id,
                                        tipo: e.tipo,
                                        nome: e.nome,
                                        grupo: e.grupo_id,
                                      })
                                    }
                                    aria-label="Alterar"
                                    className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                  >
                                    <PencilLine className="size-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={trabalhando}
                                    onClick={() => {
                                      if (confirm(`Excluir ${e.nome}?`)) executar(() => excluirEquipamento(e.id));
                                    }}
                                    aria-label="Excluir"
                                    className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                                  >
                                    <Trash2 className="size-4" />
                                  </button>
                                </>
                              )}
                            </span>
                          </div>
                          {emManutencao && e.motivo && <p className="text-xs text-slate-500">Motivo: {e.motivo}</p>}
                          {manutencao?.id === e.id && (
                            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                              <label className="min-w-0 flex-1 space-y-1">
                                <span className="label">O que aconteceu? (opcional, sem dados pessoais)</span>
                                <input
                                  value={manutencao.motivo}
                                  onChange={(ev) =>
                                    setManutencao({
                                      ...manutencao,
                                      motivo: ev.target.value,
                                    })
                                  }
                                  maxLength={200}
                                  placeholder="Ex.: roda quebrada"
                                  className="input px-2.5 py-1.5"
                                />
                              </label>
                              <button
                                type="button"
                                disabled={trabalhando}
                                onClick={() =>
                                  executar(
                                    () => definirStatus(e.id, "manutencao", manutencao.motivo),
                                    () => setManutencao(null),
                                  )
                                }
                                className="btn-primary"
                              >
                                Marcar em manutenção
                              </button>
                              <button type="button" onClick={() => setManutencao(null)} className={BOTAO}>
                                Cancelar
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {botaoNovo && <div className="flex justify-center">{botaoNovo}</div>}
                </>
              )}
            </section>
          );
        })}
      </div>

      <p className="flex items-start gap-3 rounded-xl bg-slate-200/70 px-4 py-3 text-sm text-slate-600">
        <Info className="mt-0.5 size-4 shrink-0" />
        Em manutenção, a unidade fica indisponível para os horários. Se faltar unidade em horários já marcados, aparece
        um aviso para revisar.
      </p>
    </div>
  );
}
