import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { LogoPena } from "@/app/logo-pena";

// Moldura dos textos públicos (privacidade e termos): abrem sem login.

export function Documento({
  titulo,
  ultimaAlteracao,
  aviso,
  children,
}: {
  titulo: string;
  /** dd/mm/aaaa */
  ultimaAlteracao: string;
  aviso?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
      <Link
        href="/configuracoes"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Voltar ao Baruk
      </Link>
      <article className="card mt-4 space-y-6 p-6 sm:p-8">
        <header className="space-y-3 border-b border-slate-100 pb-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-primaria-700">
            <LogoPena className="size-5" />
            Baruk
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{titulo}</h1>
          <p className="text-sm text-slate-500">Última alteração: {ultimaAlteracao}</p>
          {aviso}
        </header>
        <div className="space-y-6 text-[15px] leading-relaxed text-slate-700">{children}</div>
      </article>
    </main>
  );
}

export function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
      {children}
    </section>
  );
}

export function Lista({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1.5 pl-5 marker:text-slate-400">{children}</ul>;
}
