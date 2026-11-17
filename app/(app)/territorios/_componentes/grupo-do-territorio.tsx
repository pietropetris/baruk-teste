"use client";

import { useState, useTransition } from "react";
import { CircleAlert, Loader2, UsersRound } from "lucide-react";
import { definirGrupoTerritorio } from "../actions";

/**
 * Grupo de campo do território (opcional): sem grupo, o território é da congregação toda.
 * Quem edita escolhe e salva na hora; os demais só veem o grupo, se houver.
 */
export function GrupoDoTerritorio({
  territorioId,
  grupoInicial,
  grupos,
  podeEditar,
}: {
  territorioId: string;
  grupoInicial: number | null;
  grupos: { id: number; nome: string }[];
  podeEditar: boolean;
}) {
  const [grupo, setGrupo] = useState<number | null>(grupoInicial);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  if (grupos.length === 0) return null;
  const nome = grupos.find((g) => g.id === grupo)?.nome;

  if (!podeEditar) {
    return nome ? (
      <p className="flex items-center gap-1.5 text-sm text-slate-600">
        <UsersRound className="size-4 shrink-0" /> Território do {nome}
      </p>
    ) : null;
  }

  function mudar(valor: string) {
    const novo = valor === "" ? null : Number(valor);
    const antes = grupo;
    setGrupo(novo);
    setErro(null);
    iniciar(async () => {
      const r = await definirGrupoTerritorio(territorioId, novo);
      if (!r.ok) {
        setGrupo(antes);
        setErro(r.mensagem);
      }
    });
  }

  return (
    <div className="space-y-1">
      <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <UsersRound className="size-4 shrink-0" />
        Grupo de campo
        <select
          value={grupo ?? ""}
          onChange={(e) => mudar(e.target.value)}
          disabled={salvando}
          className="input w-auto px-2.5 py-1.5"
          aria-label="Grupo de campo do território"
        >
          <option value="">Congregação toda (sem grupo)</option>
          {grupos.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nome}
            </option>
          ))}
        </select>
        {salvando && <Loader2 className="size-4 animate-spin" />}
      </label>
      {erro && (
        <p role="alert" className="flex items-center gap-1.5 text-xs text-red-700">
          <CircleAlert className="size-3.5 shrink-0" />
          {erro}
        </p>
      )}
    </div>
  );
}
