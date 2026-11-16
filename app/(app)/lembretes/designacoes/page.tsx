import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarRange, ChevronRight } from "lucide-react";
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
      <section className="card overflow-hidden">
        <AvisoDesignacoes inicial={prefs.designacoes} />
      </section>
      <section className="card overflow-hidden">
        <AvisoVespera inicial={prefs.vespera} />
      </section>
      {prefs.editor.eEditor && (
        <section className="card overflow-hidden">
          <AvisoEditor inicial={prefs.editor} />
        </section>
      )}
      <Link
        href="/designacoes"
        className="card flex items-center gap-3 px-5 py-3.5 text-sm font-medium text-primaria-700 transition hover:bg-slate-50 sm:px-6"
      >
        <CalendarRange className="size-4 shrink-0" />
        <span className="flex-1">Ver as designações da semana</span>
        <ChevronRight className="size-4 shrink-0 text-slate-300" />
      </Link>
    </div>
  );
}
