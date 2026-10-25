import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileText, ShieldCheck, Trash2, type LucideIcon } from "lucide-react";
import { Aparencia } from "./aparencia";
import { SecaoNotificacoes } from "./_notificacoes/secao";
import { SecaoLembretes } from "./_lembretes/secao";

export const metadata: Metadata = { title: "Configurações" };

// Configurações do aplicativo: aparência (neste aparelho), notificações e privacidade.
export default function ConfiguracoesPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Configurações</h1>
      </div>
      <Aparencia />
      <Suspense fallback={<div className="skeleton h-64 rounded-2xl" />}>
        <SecaoNotificacoes />
      </Suspense>
      <Suspense fallback={null}>
        <SecaoLembretes />
      </Suspense>

      <section className="card overflow-hidden">
        <h2 className="px-5 pt-5 font-semibold sm:px-6">Privacidade</h2>
        <ul className="mt-2 divide-y divide-slate-100">
          <Item href="/privacidade" icone={ShieldCheck} rotulo="Como o Baruk usa seus dados" />
          <Item href="/termos" icone={FileText} rotulo="Termos de uso" />
          <Item href="/configuracoes/exclusao" icone={Trash2} rotulo="Solicitar exclusão dos meus dados" />
        </ul>
      </section>
    </div>
  );
}

function Item({ href, icone: Icone, rotulo }: { href: string; icone: LucideIcon; rotulo: string }) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center gap-3 px-5 py-3.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 sm:px-6"
      >
        <Icone className="size-4 shrink-0 text-slate-400" />
        <span className="flex-1">{rotulo}</span>
        <ChevronRight className="size-4 shrink-0 text-slate-300" />
      </Link>
    </li>
  );
}
