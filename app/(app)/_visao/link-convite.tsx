"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";

/**
 * Link do convite para a pessoa abrir, mostrado quando o e-mail do Baruk não está
 * configurado: quem convidou copia e manda por WhatsApp ou onde preferir.
 */
export function LinkConvite({ link }: { link: string }) {
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(t);
  }, [copiado]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
    } catch {
      // Sem permissão para copiar: a pessoa pode selecionar o texto abaixo.
    }
  }

  return (
    <div className="space-y-2 rounded-2xl bg-slate-200/60 p-3 text-sm">
      <p className="flex items-start gap-2 text-slate-700">
        <Link2 className="mt-0.5 size-4 shrink-0 text-slate-500" />
        <span>
          O e-mail do Baruk não está configurado, então nenhum e-mail foi enviado. Copie o link e mande para a pessoa
          (WhatsApp, por exemplo). Ele serve para uma pessoa só e é pessoal: não compartilhe.
        </span>
      </p>
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={link}
          aria-label="Link do convite"
          onFocus={(e) => e.currentTarget.select()}
          className="input min-w-0 flex-1 text-xs"
        />
        <button type="button" onClick={copiar} className="btn-secondary shrink-0 px-3 py-2 text-xs">
          {copiado ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copiado ? "Copiado" : "Copiar link"}
        </button>
      </div>
    </div>
  );
}
