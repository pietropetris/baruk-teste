"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopiarBotao({
  valor,
  rotulo,
  claro,
  caixa = false,
}: {
  /** O que copiar: um número (sem formatação) ou um texto. */
  valor: number | string;
  rotulo: string;
  /** Use em fundos escuros (cartão em destaque). */
  claro?: boolean;
  /** Botão quadrado com fundo próprio (cartões de resumo). */
  caixa?: boolean;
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

  const cores = caixa
    ? claro
      ? "bg-white/15 text-primaria-100 hover:bg-white/25 hover:text-white"
      : "bg-slate-200/70 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
    : claro
      ? "text-primaria-100 hover:bg-white/15 hover:text-white"
      : "text-slate-400 hover:bg-slate-100 hover:text-slate-700";

  return (
    <button
      type="button"
      onClick={copiar}
      title={copiado ? "Copiado!" : `Copiar ${rotulo.toLowerCase()}`}
      aria-label={copiado ? "Copiado!" : `Copiar ${rotulo.toLowerCase()}`}
      className={`relative flex items-center justify-center transition ${caixa ? "size-9 rounded-lg" : "-m-1 size-7 rounded-md"} ${cores}`}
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
