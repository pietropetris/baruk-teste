import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileText, ShieldCheck, Trash2, type LucideIcon } from "lucide-react";
import { TituloCartao } from "../_administracao/titulo";
import { getPessoa } from "@/lib/pessoa";
import { Aparencia, type LocalDoSol } from "./aparencia";
import { SecaoNotificacoes } from "./_notificacoes/secao";
import { SecaoSeguranca } from "./_seguranca/secao";

export const metadata: Metadata = { title: "Configurações" };

// Configurações do aplicativo: aparência (neste aparelho), onde receber notificações e privacidade.
// Os lembretes em si ficam na área Lembretes (/lembretes).
export default function ConfiguracoesPage() {
  return (
    <div className="space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Configurações</h1>
      {/* Celular: uma coluna. Desktop: Aparência e Verificação à esquerda; Notificações e Privacidade à direita. */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-5">
          <div className="order-1">
            <Suspense fallback={<div className="skeleton h-48 rounded-3xl" />}>
              <AparenciaComLocal />
            </Suspense>
          </div>
          <div className="order-2">
            <Suspense fallback={<div className="skeleton h-40 rounded-3xl" />}>
              <SecaoSeguranca />
            </Suspense>
          </div>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-5">
          <div className="order-3">
            <Suspense fallback={<div className="skeleton h-64 rounded-3xl" />}>
              <SecaoNotificacoes />
            </Suspense>
          </div>

          <section className="card order-4 overflow-hidden rounded-3xl">
            <div className="px-6 pt-6 pb-4">
              <TituloCartao icone={ShieldCheck}>Privacidade</TituloCartao>
            </div>
            <ul className="divide-y divide-slate-200 border-t border-slate-200">
              <Item href="/privacidade" icone={ShieldCheck} rotulo="Como o Baruk usa seus dados" />
              <Item href="/termos" icone={FileText} rotulo="Termos de uso" />
              <Item href="/configuracoes/exclusao" icone={Trash2} rotulo="Solicitar exclusão dos meus dados" perigo />
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function Item({
  href,
  icone: Icone,
  rotulo,
  perigo,
}: {
  href: string;
  icone: LucideIcon;
  rotulo: string;
  perigo?: boolean;
}) {
  return (
    <li>
      <Link
        href={href}
        className={`flex items-center gap-4 px-6 py-4 text-base font-bold transition hover:bg-slate-50 ${perigo ? "text-red-700" : "text-slate-900"}`}
      >
        <Icone className={`size-5 shrink-0 ${perigo ? "text-red-700" : "text-slate-600"}`} />
        <span className="flex-1">{rotulo}</span>
        <ChevronRight className="size-5 shrink-0 text-slate-400" />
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
      .maybeSingle<{
        localizacao_nome: string | null;
        localizacao_lat: number | null;
        localizacao_lon: number | null;
      }>();
    if (data?.localizacao_nome && data.localizacao_lat != null && data.localizacao_lon != null) {
      local = {
        nome: data.localizacao_nome,
        lat: data.localizacao_lat,
        lon: data.localizacao_lon,
      };
    }
  }
  return <Aparencia local={local} />;
}
