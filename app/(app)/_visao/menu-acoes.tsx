"use client";

import { useEffect, useRef, useState } from "react";
import { EllipsisVertical, type LucideIcon } from "lucide-react";

export type ItemMenu = {
  rotulo: string;
  icone: LucideIcon;
  onSelect: () => void;
  perigo?: boolean;
  desativado?: boolean;
  dica?: string;
};

/** Menu de três pontos. Fecha ao escolher, ao clicar fora ou com Esc. */
export function MenuAcoes({ rotulo, itens }: { rotulo: string; itens: ItemMenu[] }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function fora(e: PointerEvent) {
      if (!raiz.current?.contains(e.target as Node)) setAberto(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") setAberto(false);
    }
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  return (
    <div ref={raiz} className="relative -mt-1 -mr-2 shrink-0">
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={rotulo}
        title="Mais ações"
        className="flex size-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      >
        <EllipsisVertical className="size-5" />
      </button>
      {aberto && (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-1 w-max max-w-72 min-w-48 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
        >
          {itens.map(({ rotulo: r, icone: Icone, onSelect, perigo, desativado, dica }) => (
            <button
              key={r}
              type="button"
              role="menuitem"
              disabled={desativado}
              title={dica}
              onClick={() => {
                setAberto(false);
                onSelect();
              }}
              className={`flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${
                perigo
                  ? "text-red-700 hover:bg-red-50 disabled:hover:bg-transparent"
                  : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icone className="size-4" />
              <span>
                {r}
                {desativado && dica && (
                  <span className="block text-xs text-slate-400">{dica}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
