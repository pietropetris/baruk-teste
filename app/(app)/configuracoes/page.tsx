import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileText, ShieldCheck, Trash2, type LucideIcon } from "lucide-react";
import { getPessoa } from "@/lib/pessoa";
import { Aparencia, type LocalDoSol } from "./aparencia";
import { SecaoNotificacoes } from "./_notificacoes/secao";
import { SecaoSeguranca } from "./_seguranca/secao";

export const metadata: Metadata = { title: "Configurações" };

// Configurações do aplicativo: aparência (neste aparelho), onde receber notificações e privacidade.
// Os lembretes em si ficam na área Lembretes (/lembretes).
export default function ConfiguracoesPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Configurações</h1>
      </div>
      <Suspense fallback={<div className="skeleton h-48 rounded-2xl" />}>
        <AparenciaComLocal />
      </Suspense>
      <Suspense fallback={<div className="skeleton h-40 rounded-2xl" />}>
        <SecaoSeguranca />
      </Suspense>
      <Suspense fallback={<div className="skeleton h-64 rounded-2xl" />}>
        <SecaoNotificacoes />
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

/** A aparência é do aparelho; só o lugar do "alternado pelo sol" vem da congregação (Territórios). */
async function AparenciaComLocal() {
  const { supabase, pessoa } = await getPessoa();
  let local: LocalDoSol | null = null;
  if (pessoa) {
    const { data } = await supabase
      .from("congregacoes")
      .select("localizacao_nome, localizacao_lat, localizacao_lon")
      .eq("id", pessoa.congregacao_id)
      .maybeSingle<{ localizacao_nome: string | null; localizacao_lat: number | null; localizacao_lon: number | null }>();
    if (data?.localizacao_nome && data.localizacao_lat != null && data.localizacao_lon != null) {
      local = { nome: data.localizacao_nome, lat: data.localizacao_lat, lon: data.localizacao_lon };
    }
  }
  return <Aparencia local={local} />;
}
