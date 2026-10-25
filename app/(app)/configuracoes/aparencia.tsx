"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { EVENTO_TEMA, lerPreferencia, salvarPreferencia, type PreferenciaTema } from "@/lib/tema";

const OPCOES: { valor: PreferenciaTema; rotulo: string; descricao: string; icone: LucideIcon }[] = [
  { valor: "claro", rotulo: "Claro", descricao: "Fundo marfim", icone: Sun },
  { valor: "escuro", rotulo: "Escuro", descricao: "Mais confortável à noite", icone: Moon },
  { valor: "automatico", rotulo: "Automático", descricao: "Segue o aparelho", icone: Monitor },
];

function assinar(aoMudar: () => void) {
  window.addEventListener(EVENTO_TEMA, aoMudar);
  window.addEventListener("storage", aoMudar);
  return () => {
    window.removeEventListener(EVENTO_TEMA, aoMudar);
    window.removeEventListener("storage", aoMudar);
  };
}

/** Escolha entre tema claro, escuro ou o do aparelho. */
export function Aparencia() {
  const atual = useSyncExternalStore(assinar, lerPreferencia, () => null);

  return (
    <section className="card p-5 sm:p-6">
      <h2 className="font-semibold">Aparência</h2>
      <p className="mt-1 text-sm text-slate-500">Vale para este aparelho.</p>
      <div role="radiogroup" aria-label="Tema" className="mt-4 grid gap-3 sm:grid-cols-3">
        {OPCOES.map((o) => {
          const marcado = atual === o.valor;
          const Icone = o.icone;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={marcado}
              onClick={() => salvarPreferencia(o.valor)}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition sm:flex-col sm:items-start sm:gap-2 ${
                marcado
                  ? "border-primaria-400 bg-primaria-50 ring-2 ring-primaria-500/20"
                  : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <Icone className={`size-5 shrink-0 ${marcado ? "text-primaria-600" : "text-slate-400"}`} />
              <span>
                <span className="block text-sm font-medium text-slate-900">{o.rotulo}</span>
                <span className="block text-xs text-slate-500">{o.descricao}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
