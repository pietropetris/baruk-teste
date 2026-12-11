import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ChevronRight } from "lucide-react";
import { exigirLembretes } from "../_acesso";
import { carregarPreferencias } from "../_preferencias/dados";
import { AvisoDesignacoes, AvisoEditor, AvisoVespera } from "../_preferencias/formularios";

export const metadata: Metadata = { title: "Lembretes de designações" };

// Aba Designações: resumo semanal das partes, indicadores, som, saída de
// campo e limpeza da própria pessoa (envio em lib/notificacoes/agenda.ts).
export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-48 rounded-2xl" />}>
      <Designacoes />
    </Suspense>
  );
}

async function Designacoes() {
  await exigirLembretes();
  const prefs = await carregarPreferencias();
  if (!prefs) return null;
  return (
    <div className="space-y-4">
      <section className="card overflow-hidden rounded-3xl">
        <AvisoDesignacoes inicial={prefs.designacoes} />
      </section>
      <section className="card overflow-hidden rounded-3xl">
        <AvisoVespera inicial={prefs.vespera} />
      </section>
      {prefs.editor.eEditor && (
        <section className="card overflow-hidden rounded-3xl">
          <AvisoEditor inicial={prefs.editor} />
        </section>
      )}
      <Link
        href="/designacoes"
        className="card flex items-center gap-4 rounded-3xl px-6 py-5 text-lg font-bold text-primaria-900 transition hover:bg-slate-50"
      >
        <CalendarDays className="size-5 shrink-0 text-slate-500" />
        <span className="flex-1">Ver as designações da semana</span>
        <ChevronRight className="size-5 shrink-0 text-slate-400" />
      </Link>
    </div>
  );
}
