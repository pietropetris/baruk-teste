"use client";

import { useState, useTransition } from "react";
import { CircleAlert, LoaderCircle, UserRound, X } from "lucide-react";
import { definirEditorDesignacoes } from "./actions";

/** Máximo de editores por congregação (o banco também confere). */
const MAXIMO = 3;

/**
 * Editores de Designações (migração 025): editam as reuniões, o campo, a
 * limpeza e os indicadores e som. O coordenador e o secretário escolhem até
 * três; os demais da administração só veem.
 */
export function EditoresDesignacoes({
  editores,
  opcoes,
  podeEditar,
}: {
  editores: { id: string; nome: string }[];
  /** Pessoas ativas da congregação. */
  opcoes: { id: string; nome: string }[];
  podeEditar: boolean;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const ids = new Set(editores.map((e) => e.id));

  const definir = (id: string, incluir: boolean) =>
    iniciar(async () => {
      setErro(null);
      const r = await definirEditorDesignacoes(id, incluir);
      if (!r.ok) setErro(r.mensagem);
    });

  return (
    <div className="space-y-3">
      {editores.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-slate-400">
          <UserRound className="size-4 shrink-0" />
          Ninguém designado
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {editores.map((e) => (
            <li
              key={e.id}
              className="inline-flex h-11 items-center gap-1 rounded-xl bg-slate-200/70 pr-2 pl-4 text-base font-semibold text-slate-800"
            >
              {e.nome}
              {podeEditar ? (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => definir(e.id, false)}
                  aria-label={`Tirar ${e.nome} dos editores`}
                  className="flex size-7 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                >
                  <X className="size-3.5" />
                </button>
              ) : (
                <span className="w-2" />
              )}
            </li>
          ))}
        </ul>
      )}
      {podeEditar && editores.length < MAXIMO && (
        <select
          value=""
          disabled={ocupado}
          onChange={(e) => e.target.value && definir(e.target.value, true)}
          aria-label="Incluir editor de designações"
          className="input h-12 w-full rounded-xl px-4 text-base sm:w-80"
        >
          <option value="">
            + Incluir editor ({editores.length} de {MAXIMO})
          </option>
          {opcoes
            .filter((p) => !ids.has(p.id))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
        </select>
      )}
      {ocupado && <LoaderCircle className="size-4 animate-spin text-slate-400" />}
      {erro && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-red-700">
          <CircleAlert className="size-4 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}
