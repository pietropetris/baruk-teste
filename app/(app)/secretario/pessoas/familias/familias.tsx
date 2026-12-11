"use client";

import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, Plus, Trash2, X } from "lucide-react";
import {
  criarFamilia,
  excluirFamilia,
  moverParaFamilia,
  renomearFamilia,
  tirarDaFamilia,
  type Resultado,
} from "./actions";

type Familia = { id: number; nome: string };
type PessoaFamilia = { id: string; nome: string };

/**
 * Famílias da congregação: uma pessoa fica em uma família só. Servem às
 * designações (irmão e irmã só fazem uma parte juntos se forem da mesma
 * família).
 */
export function Familias({
  familias,
  pessoas,
  membros,
}: {
  familias: Familia[];
  /** Pessoas ativas, em ordem de nome. */
  pessoas: PessoaFamilia[];
  /** Família de cada pessoa. */
  membros: Record<string, number>;
}) {
  const [novo, setNovo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const nomeFamilia = (id: number | undefined) => familias.find((f) => f.id === id)?.nome;

  const executar = (acao: () => Promise<Resultado>, depois?: () => void) =>
    iniciar(async () => {
      setErro(null);
      const r = await acao();
      if (!r.ok) setErro(r.mensagem);
      else depois?.();
    });

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
      <div className="space-y-4">
        {familias.length === 0 && (
          <p className="card px-5 py-8 text-center text-sm text-slate-500">Nenhuma família criada ainda.</p>
        )}

        <ul className="space-y-3">
          {familias.map((f) => {
            const doGrupo = pessoas.filter((p) => membros[p.id] === f.id);
            return (
              <li key={f.id} className="card space-y-4 rounded-3xl p-5">
                <div className="flex items-center gap-2">
                  <input
                    defaultValue={f.nome}
                    maxLength={60}
                    aria-label="Nome da família"
                    onBlur={(e) => {
                      const nome = e.target.value.trim();
                      if (nome && nome !== f.nome) executar(() => renomearFamilia(f.id, nome));
                    }}
                    className="input h-14 min-w-0 flex-1 rounded-xl px-5 text-lg font-bold"
                  />
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => {
                      if (confirm(`Excluir ${f.nome}? As pessoas continuam cadastradas, só sem família.`)) {
                        executar(() => excluirFamilia(f.id));
                      }
                    }}
                    aria-label={`Excluir ${f.nome}`}
                    title={`Excluir ${f.nome}`}
                    className="flex size-11 items-center justify-center rounded-full text-red-700 transition hover:bg-red-50"
                  >
                    <Trash2 className="size-5" />
                  </button>
                </div>
                <div className="flex flex-wrap gap-3">
                  {doGrupo.map((p) => (
                    <span
                      key={p.id}
                      className="inline-flex h-12 items-center gap-2 rounded-xl bg-slate-200/70 pr-2 pl-4 text-base font-semibold text-slate-800"
                    >
                      {p.nome}
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => executar(() => tirarDaFamilia(p.id))}
                        aria-label={`Tirar ${p.nome} da família`}
                        className="flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                      >
                        <X className="size-4" />
                      </button>
                    </span>
                  ))}
                  <label className="relative inline-flex h-12 cursor-pointer items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 text-base font-bold text-slate-800 transition focus-within:ring-4 focus-within:ring-primaria-500/20 hover:bg-slate-50">
                    <Plus className="size-5" />
                    Incluir pessoa
                    <select
                      value=""
                      disabled={ocupado}
                      onChange={(e) => e.target.value && executar(() => moverParaFamilia(e.target.value, f.id))}
                      aria-label={`Incluir pessoa em ${f.nome}`}
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                    >
                      <option value="">Incluir pessoa</option>
                      {pessoas
                        .filter((p) => membros[p.id] !== f.id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nome}
                            {membros[p.id] ? ` (sai de ${nomeFamilia(membros[p.id])})` : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
              </li>
            );
          })}
        </ul>

        {erro && (
          <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
            <CircleAlert className="size-4 shrink-0" />
            {erro}
          </p>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (novo.trim())
            executar(
              () => criarFamilia(novo),
              () => setNovo(""),
            );
        }}
        className="space-y-3 rounded-3xl border-2 border-dashed border-slate-300 p-5"
      >
        <label htmlFor="familia-nova" className="block text-base font-bold text-slate-700">
          Nova família
        </label>
        <input
          id="familia-nova"
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          maxLength={60}
          placeholder="Ex.: Família Silva"
          className="input h-12 rounded-xl px-4 text-base"
        />
        <button
          type="submit"
          disabled={ocupado || !novo.trim()}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primaria-600 text-base font-bold text-white transition hover:bg-primaria-500 disabled:bg-slate-200 disabled:text-slate-500"
        >
          {ocupado ? <LoaderCircle className="size-5 animate-spin" /> : <Plus className="size-5" />}
          Criar família
        </button>
      </form>
    </div>
  );
}
