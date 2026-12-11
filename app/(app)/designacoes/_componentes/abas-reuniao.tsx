import Link from "next/link";
import { Sparkles } from "lucide-react";

/**
 * Abas da página Reunião: Meio de semana e Fim de semana (a mesma página, dois conteúdos). Cada aba mantém a
 * semana aberta.
 */
export function AbasReuniao({
  aba,
  semana,
  sugerir = false,
}: {
  aba: "meio" | "fim";
  semana: string;
  sugerir?: boolean;
}) {
  const item = (valor: "meio" | "fim", rotulo: string, href: string) => (
    <Link
      href={`${href}?semana=${semana}`}
      aria-current={aba === valor ? "page" : undefined}
      className={`flex-1 rounded-xl px-3 py-2.5 text-center text-base font-semibold transition ${
        aba === valor ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
      }`}
    >
      {rotulo}
    </Link>
  );
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <nav aria-label="Reunião" className="flex w-full gap-1 rounded-2xl bg-slate-200/60 p-1 sm:max-w-md">
        {item("meio", "Meio de semana", "/designacoes")}
        {item("fim", "Fim de semana", "/designacoes/fim-de-semana")}
      </nav>
      {/* Desktop: "Sugerir quem falta" no topo, ao lado das abas (no celular e no tablet fica no fim da lista). */}
      {sugerir && (
        <Link href="/designacoes/sorteio" className="btn-primary hidden h-12 gap-2 px-5 text-base lg:inline-flex">
          <Sparkles className="size-4" />
          Sugerir quem falta
        </Link>
      )}
    </div>
  );
}
