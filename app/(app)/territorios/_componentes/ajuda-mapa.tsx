"use client";

import { useEffect, useState } from "react";
import { CircleHelp, X } from "lucide-react";

// Instrução de desenho no canto inferior esquerdo do mapa: abre sozinha, fecha
// depois de 8 s (ou ao tocar nela, ou no X) e fica o "?" para ler de novo.
// Use com `key={texto}` para reabrir quando a instrução mudar.

const SEGUNDOS = 8;

export function AjudaMapa({ texto }: { texto: string }) {
  const [aberta, setAberta] = useState(true);

  useEffect(() => {
    if (!aberta) return;
    const t = setTimeout(() => setAberta(false), SEGUNDOS * 1000);
    return () => clearTimeout(t);
  }, [aberta]);

  if (!aberta) {
    return (
      <button
        type="button"
        onClick={() => setAberta(true)}
        aria-label="Ver as instruções de desenho"
        className="absolute bottom-8 left-2 z-10 grid size-9 place-items-center rounded-full bg-white text-primaria-700 shadow"
      >
        <CircleHelp className="size-5" />
      </button>
    );
  }
  return (
    <div
      role="status"
      onClick={() => setAberta(false)}
      className="absolute bottom-8 left-2 z-10 flex max-w-[min(22rem,calc(100%-1rem))] items-start gap-2 rounded-lg bg-white/95 py-2 pr-1.5 pl-3 text-xs text-slate-700 shadow"
    >
      <span className="flex-1">{texto}</span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setAberta(false);
        }}
        aria-label="Fechar as instruções"
        className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-100"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
