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
    <div className="space-y-4">
      {familias.length === 0 && (
        <p className="card px-5 py-8 text-center text-sm text-slate-500">Nenhuma família criada ainda.</p>
      )}

      <ul className="space-y-3">
        {familias.map((f) => {
          const doGrupo = pessoas.filter((p) => membros[p.id] === f.id);
          return (
            <li key={f.id} className="card space-y-3 p-4">
              <div className="flex items-center gap-2">
                <input
                  defaultValue={f.nome}
                  maxLength={60}
                  aria-label="Nome da família"
                  onBlur={(e) => {
                    const nome = e.target.value.trim();
                    if (nome && nome !== f.nome) executar(() => renomearFamilia(f.id, nome));
                  }}
                  className="input min-w-0 flex-1 px-2.5 py-1.5 font-medium"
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
                  className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {doGrupo.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pr-1 pl-2.5 text-xs font-medium text-slate-700"
                  >
                    {p.nome}
                    <button
                      type="button"
                      disabled={ocupado}
                      onClick={() => executar(() => tirarDaFamilia(p.id))}
                      aria-label={`Tirar ${p.nome} da família`}
                      className="flex size-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
                <select
                  value=""
                  disabled={ocupado}
                  onChange={(e) => e.target.value && executar(() => moverParaFamilia(e.target.value, f.id))}
                  aria-label={`Incluir pessoa em ${f.nome}`}
                  className="input w-auto px-2 py-1 text-xs"
                >
                  <option value="">+ Incluir pessoa</option>
                  {pessoas
                    .filter((p) => membros[p.id] !== f.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                        {membros[p.id] ? ` (sai de ${nomeFamilia(membros[p.id])})` : ""}
                      </option>
                    ))}
                </select>
              </div>
            </li>
          );
        })}
      </ul>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (novo.trim()) executar(() => criarFamilia(novo), () => setNovo(""));
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input
          value={novo}
          onChange={(e) => setNovo(e.target.value)}
          maxLength={60}
          placeholder="Ex.: Família Silva"
          aria-label="Nome da família nova"
          className="input w-full px-2.5 py-1.5 sm:w-64"
        />
        <button type="submit" disabled={ocupado || !novo.trim()} className="btn-secondary py-1.5">
          {ocupado ? <LoaderCircle className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Criar família
        </button>
      </form>
      {erro && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}
