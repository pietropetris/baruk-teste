"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopiarBotao({
  valor,
  rotulo,
  claro,
}: {
  /** O que copiar: um número (sem formatação) ou um texto. */
  valor: number | string;
  rotulo: string;
  /** Use em fundos escuros (cartão em destaque). */
  claro?: boolean;
}) {
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(false), 1800);
    return () => clearTimeout(t);
  }, [copiado]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(String(valor));
      setCopiado(true);
    } catch {
      // Clipboard indisponível (ex.: HTTP sem localhost). Nada a fazer.
    }
  }

  const cores = claro
    ? "text-primaria-100 hover:bg-white/15 hover:text-white"
    : "text-slate-400 hover:bg-slate-100 hover:text-slate-700";

  return (
    <button
      type="button"
      onClick={copiar}
      title={copiado ? "Copiado!" : `Copiar ${rotulo.toLowerCase()}`}
      aria-label={copiado ? "Copiado!" : `Copiar ${rotulo.toLowerCase()}`}
      className={`relative -m-1 flex size-7 items-center justify-center rounded-md transition ${cores}`}
    >
      {copiado ? <Check className="size-4" /> : <Copy className="size-4" />}
      <span
        aria-live="polite"
        className={`pointer-events-none absolute right-0 -top-7 rounded-md bg-slate-900 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-white shadow transition ${
          copiado ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
        }`}
      >
        {copiado ? "Copiado!" : ""}
      </span>
    </button>
  );
}
