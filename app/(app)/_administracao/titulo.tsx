import type { LucideIcon } from "lucide-react";

/** Título de um cartão da administração: ícone em quadrado verde-claro (opcional) e texto em negrito. */
export function TituloCartao({ icone: Icone, children }: { icone?: LucideIcon; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-3 text-xl font-bold text-slate-900">
      {Icone && (
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primaria-100 text-primaria-800">
          <Icone className="size-5" />
        </span>
      )}
      {children}
    </h3>
  );
}
