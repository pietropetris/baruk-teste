"use client";

import { Ban, Building2, X } from "lucide-react";
import type { CasaCampo, EstadoCasa } from "../actions";

// Unidades de um prédio no trabalho de campo (migração 041): o mapa mostra o
// prédio como um retângulo; aqui se marca cada unidade com o mesmo toque das
// casas (1 = feito, 2 = não encontrado, 3 = limpa). Sem nomes nem observações.

/** Só se marca o que é marcável; cópias guardadas antes da 041 não trazem o campo. */
export const ehMarcavel = (c: CasaCampo) => c.marcavel !== false && c.tipo !== "condominio";

/** Prédio que tem unidades (então ele próprio não se marca). */
export const ehPredioComUnidades = (c: CasaCampo) => c.tipo === "predio" && c.marcavel === false;

export function PainelPredio({
  predio,
  casas,
  estados,
  onTocar,
  onFechar,
}: {
  predio: CasaCampo;
  casas: CasaCampo[];
  estados: Record<string, EstadoCasa | null>;
  onTocar: (unidade: CasaCampo) => void;
  onFechar: () => void;
}) {
  const unidades = casas
    .filter((c) => c.tipo === "unidade" && c.pai_id === predio.id)
    .sort((a, b) =>
      (a.numero ?? "").localeCompare(b.numero ?? "", "pt-BR", {
        numeric: true,
      }),
    );
  const marcaveis = unidades.filter((u) => !u.nao_visitar);
  const resolvidas = marcaveis.filter((u) => estados[u.id]).length;

  return (
    <div className="card space-y-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <Building2 className="size-4 text-slate-500" />
            {predio.nome ?? "Prédio"}
            {predio.numero ? ` ${predio.numero}` : ""}
          </h2>
          <p className="text-xs text-slate-500">
            {resolvidas} de {marcaveis.length} unidades marcadas
          </p>
        </div>
        <button type="button" onClick={onFechar} className="btn-secondary px-2 py-1" aria-label="Fechar o prédio">
          <X className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
        {unidades.map((u) => {
          const e = estados[u.id];
          const cor = u.nao_visitar
            ? "border-red-300 bg-red-50 text-red-700"
            : e === "feito"
              ? "border-primaria-600 bg-primaria-100 text-primaria-800"
              : e === "nao_encontrado"
                ? "border-amber-400 bg-amber-100 text-amber-800"
                : "border-slate-200 bg-white text-slate-900";
          return (
            <button
              key={u.id}
              type="button"
              disabled={u.nao_visitar}
              onClick={() => onTocar(u)}
              className={`flex min-h-10 items-center justify-center gap-1 rounded-lg border px-1 text-sm font-medium ${cor}`}
            >
              {u.nao_visitar && <Ban className="size-3" />}
              {u.numero ?? "—"}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-slate-500">Verde = feito, âmbar = não encontrado, vermelho = não visitar.</p>
    </div>
  );
}
