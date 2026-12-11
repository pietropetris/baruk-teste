"use client";

import { ChevronDown, UserRound } from "lucide-react";
import type { PessoaDesignavel } from "@/lib/designacoes/tipos";
import { EscolherPessoa, nomeDe } from "../../designacoes/_componentes/escolher-pessoa";

/**
 * Quem faz o horário: cartão com o nome (ou "A designar", em âmbar e tracejado). O toque abre a lista
 * nativa do aparelho, que fica por cima, invisível.
 */
export function SeletorPublicador({
  rotulo,
  pessoas,
  valor,
  aoMudar,
}: {
  rotulo: string;
  pessoas: PessoaDesignavel[];
  valor: string | null;
  aoMudar: (id: string | null) => void;
}) {
  const nome = nomeDe(pessoas, valor);
  return (
    <div
      className={`relative flex min-h-14 items-center gap-3 rounded-xl border px-3 py-2 transition focus-within:ring-4 focus-within:ring-primaria-500/15 ${
        nome ? "border-slate-300 bg-white" : "border-dashed border-amber-300 bg-amber-50"
      }`}
    >
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${nome ? "bg-primaria-100 text-primaria-800" : "bg-amber-100 text-amber-800"}`}
      >
        <UserRound className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-xs font-semibold ${nome ? "text-slate-500" : "text-amber-900"}`}>{rotulo}</span>
        <span className={`block truncate text-base font-semibold ${nome ? "text-slate-900" : "text-amber-800"}`}>
          {nome ?? "A designar"}
        </span>
      </span>
      <ChevronDown className={`size-5 shrink-0 ${nome ? "text-slate-500" : "text-amber-900"}`} />
      <EscolherPessoa
        pessoas={pessoas}
        regra="qualquer"
        valor={valor}
        aoMudar={aoMudar}
        rotulo={rotulo}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}
