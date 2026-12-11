"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, EllipsisVertical, Eye, EyeOff } from "lucide-react";
import { salvarMediasAnuais } from "./actions";
import type { MediasAnuais } from "./medias-anuais";

/**
 * Menu ⋮ do topo da aba Reuniões: mostrar/esconder as médias anuais e, com
 * elas visíveis, mostrá-las só em setembro. Fica aberto ao escolher, para dar
 * para marcar a subopção em seguida; fecha ao clicar fora ou com Esc.
 */
export function OpcoesMedias({ valor }: { valor: MediasAnuais }) {
  const [aberto, setAberto] = useState(false);
  const [atual, setAtual] = useState(valor);
  const [, iniciar] = useTransition();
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

  function escolher(novo: MediasAnuais) {
    setAtual(novo);
    iniciar(() => salvarMediasAnuais(novo));
  }

  const visiveis = atual !== "nunca";
  const item =
    "flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-sm text-slate-700 transition hover:bg-slate-50";

  return (
    <div ref={raiz} className="relative -mr-2 shrink-0 sm:mr-0">
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label="Opções das médias"
        title="Opções das médias"
        className="flex size-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
      >
        <EllipsisVertical className="size-5" />
      </button>
      {aberto && (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => escolher(visiveis ? "nunca" : "sempre")}
            className={item}
          >
            {visiveis ? <EyeOff className="size-4 shrink-0" /> : <Eye className="size-4 shrink-0" />}
            {visiveis ? "Esconder médias anuais" : "Mostrar médias anuais"}
          </button>
          {visiveis && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={atual === "setembro"}
              onClick={() => escolher(atual === "setembro" ? "sempre" : "setembro")}
              className={`${item} border-t border-slate-200 pl-9`}
            >
              <span
                className={`flex size-4 shrink-0 items-center justify-center rounded border ${
                  atual === "setembro" ? "border-primaria-600 bg-primaria-600 text-white" : "border-slate-300"
                }`}
              >
                {atual === "setembro" && <Check className="size-3" strokeWidth={3} />}
              </span>
              Mostrar médias anuais apenas no mês de setembro
            </button>
          )}
        </div>
      )}
    </div>
  );
}
