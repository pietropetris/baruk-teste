import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ehCoordenador, ehSecretario, exigirAdministracao } from "@/lib/permissoes";
import { SecaoAdministracao } from "../_administracao/secao";

export const metadata: Metadata = { title: "Administração" };

// Coordenador ou SS que não é secretário (o secretário vê a administração no
// fim de Pessoas da Congregação). O SS designa o servo de publicações.
export default function AdministracaoPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Administracao />
    </Suspense>
  );
}

async function Administracao() {
  const { supabase, pessoa } = await exigirAdministracao();
  if (ehSecretario(pessoa)) redirect("/secretario/pessoas#administracao");

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Administração</h1>
        <p className="mt-1 text-sm text-slate-500">
          {pessoa.congregacao?.nome ? `${pessoa.congregacao.nome} · ` : ""}{ehCoordenador(pessoa) ? "você é o coordenador da congregação." : "você é o superintendente de serviço."}
        </p>
      </div>
      <SecaoAdministracao supabase={supabase} pessoa={pessoa} />
    </div>
  );
}
