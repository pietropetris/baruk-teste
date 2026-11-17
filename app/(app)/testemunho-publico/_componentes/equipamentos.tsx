"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, PencilLine, Plus, Trash2, Wrench, X } from "lucide-react";
import { FERRAMENTAS, ROTULO_FERRAMENTA, type Equipamento, type PermissoesTP, type TipoFerramenta } from "@/lib/tp/tipos";
import { definirStatus, excluirEquipamento, salvarEquipamento } from "../actions";

type Grupo = { id: number; nome: string };

/** Carrinhos, displays e mesas: cadastro (superintendente de serviço) e status (também o servo de territórios). */
export function Equipamentos({ equipamentos, grupos, perm }: { equipamentos: Equipamento[]; grupos: Grupo[]; perm: PermissoesTP }) {
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [trabalhando, iniciar] = useTransition();
  const [novo, setNovo] = useState<{ tipo: TipoFerramenta; nome: string; grupo: number | null } | null>(null);
  const [editando, setEditando] = useState<{ id: string; tipo: TipoFerramenta; nome: string; grupo: number | null } | null>(null);
  const [manutencao, setManutencao] = useState<{ id: string; motivo: string } | null>(null);
  const nomeGrupo = (id: number | null) => grupos.find((g) => g.id === id)?.nome ?? null;

  function executar(acao: () => Promise<{ ok: boolean; mensagem?: string; aviso?: string }>, aoOk?: () => void) {
    setAviso(null);
    iniciar(async () => {
      const r = await acao();
      if (r.ok) {
        aoOk?.();
        if (r.aviso) setAviso({ ok: false, texto: r.aviso });
      } else setAviso({ ok: false, texto: r.mensagem ?? "Não foi possível salvar." });
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {FERRAMENTAS.map((t) => {
          const { plural, icone: Icone } = ROTULO_FERRAMENTA[t];
          const lista = equipamentos.filter((e) => e.tipo === t);
          const ok = lista.filter((e) => e.status === "disponivel").length;
          return (
            <div key={t} className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-slate-600">
                <Icone className="size-4 text-primaria-600" />
                {plural}
              </p>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-slate-900">{ok}</p>
              <p className="text-xs text-slate-500">
                disponíveis de {lista.length}
                {lista.length - ok > 0 ? ` · ${lista.length - ok} em manutenção` : ""}
              </p>
            </div>
          );
        })}
      </div>

      {aviso && (
        <p role="alert" className={`flex items-start gap-1.5 text-sm ${aviso.ok ? "text-primaria-700" : "text-red-700"}`}>
          {aviso.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
          {aviso.texto}
        </p>
      )}

      {FERRAMENTAS.map((t) => {
        const { plural, singular, icone: Icone } = ROTULO_FERRAMENTA[t];
        const lista = equipamentos.filter((e) => e.tipo === t);
        return (
          <section key={t} className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 px-4 py-2.5 sm:px-5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-primaria-700 sm:text-base">
                <Icone className="size-4" />
                {plural}
              </h2>
              {perm.cadastrar && novo?.tipo !== t && (
                <button
                  type="button"
                  onClick={() => setNovo({ tipo: t, nome: `${singular} ${lista.length + 1}`, grupo: null })}
                  className="btn-secondary py-1 text-sm"
                >
                  <Plus className="size-4" />
                  Adicionar
                </button>
              )}
            </div>

            {novo?.tipo === t && (
              <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
                <label className="space-y-1">
                  <span className="label">Nome ou número</span>
                  <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} maxLength={40} className="input w-48 px-2.5 py-1.5" />
                </label>
                {grupos.length > 0 && (
                  <label className="space-y-1">
                    <span className="label">Grupo (opcional)</span>
                    <select
                      value={novo.grupo ?? ""}
                      onChange={(e) => setNovo({ ...novo, grupo: e.target.value ? Number(e.target.value) : null })}
                      className="input w-48 px-2.5 py-1.5"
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
                <button
                  type="button"
                  disabled={trabalhando}
                  onClick={() => executar(() => salvarEquipamento({ tipo: novo.tipo, nome: novo.nome, grupo: novo.grupo }), () => setNovo(null))}
                  className="btn-primary"
                >
                  {trabalhando ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
                  Adicionar
                </button>
                <button type="button" onClick={() => setNovo(null)} className="btn-secondary">
                  Cancelar
                </button>
              </div>
            )}

            {lista.length === 0 ? (
              <p className="px-4 py-4 text-sm text-slate-500 sm:px-5">
                Nenhum cadastrado.{perm.cadastrar ? "" : " O superintendente de serviço cadastra."}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {lista.map((e) => {
                  const emManutencao = e.status === "manutencao";
                  return (
                    <li key={e.id} className="space-y-2 px-4 py-3 transition-colors hover:bg-primaria-50 sm:px-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {editando?.id === e.id ? (
                          <span className="flex flex-wrap items-center gap-2">
                            <input
                              value={editando.nome}
                              onChange={(ev) => setEditando({ ...editando, nome: ev.target.value })}
                              maxLength={40}
                              className="input w-44 px-2.5 py-1.5"
                              aria-label="Nome"
                            />
                            {grupos.length > 0 && (
                              <select
                                value={editando.grupo ?? ""}
                                onChange={(ev) => setEditando({ ...editando, grupo: ev.target.value ? Number(ev.target.value) : null })}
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
                                  () => salvarEquipamento({ id: editando.id, tipo: editando.tipo, nome: editando.nome, grupo: editando.grupo }),
                                  () => setEditando(null),
                                )
                              }
                              className="btn-primary py-1 text-sm"
                            >
                              Salvar
                            </button>
                            <button type="button" onClick={() => setEditando(null)} aria-label="Cancelar" className="rounded p-1 text-slate-400 hover:text-slate-700">
                              <X className="size-4" />
                            </button>
                          </span>
                        ) : (
                          <span className="text-sm">
                            <span className="font-medium text-slate-900">{e.nome}</span>
                            {nomeGrupo(e.grupo_id) && <span className="ml-2 text-xs text-primaria-700">{nomeGrupo(e.grupo_id)}</span>}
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
                                className="btn-secondary py-1 text-sm"
                              >
                                Voltou a funcionar
                              </button>
                            ) : (
                              <button type="button" onClick={() => setManutencao({ id: e.id, motivo: "" })} className="btn-secondary py-1 text-sm">
                                <Wrench className="size-4" />
                                Em manutenção
                              </button>
                            ))}
                          {perm.cadastrar && editando?.id !== e.id && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditando({ id: e.id, tipo: e.tipo, nome: e.nome, grupo: e.grupo_id })}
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
                              onChange={(ev) => setManutencao({ ...manutencao, motivo: ev.target.value })}
                              maxLength={200}
                              placeholder="Ex.: roda quebrada"
                              className="input px-2.5 py-1.5"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={trabalhando}
                            onClick={() => executar(() => definirStatus(e.id, "manutencao", manutencao.motivo), () => setManutencao(null))}
                            className="btn-primary"
                          >
                            Marcar em manutenção
                          </button>
                          <button type="button" onClick={() => setManutencao(null)} className="btn-secondary">
                            Cancelar
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      <p className="text-xs text-slate-500">
        Em manutenção, a unidade fica indisponível para os horários. Se faltar unidade em horários já marcados, aparece um aviso para revisar.
      </p>
    </div>
  );
}
