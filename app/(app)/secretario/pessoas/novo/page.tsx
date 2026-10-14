import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import { nomeDoGrupo } from "@/lib/grupos";
import type { Grupo } from "@/lib/types";
import { PessoaForm } from "../pessoa-form";

export const metadata: Metadata = { title: "Nova pessoa" };

export default function NovaPessoaPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/secretario/pessoas"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Pessoas da Congregação
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Nova pessoa</h1>
      <section className="card p-5 sm:p-6">
        <Suspense fallback={<div className="skeleton h-80" />}>
          <Formulario />
        </Suspense>
      </section>
    </div>
  );
}

async function Formulario() {
  const { supabase, pessoa } = await exigirSecretario();
  const { data: grupos } = await supabase
    .from("grupos")
    .select("id, nome")
    .eq("congregacao_id", pessoa.congregacao_id)
    .order("nome")
    .overrideTypes<Pick<Grupo, "id" | "nome">[], { merge: false }>();

  const lista = grupos ?? [];
  return (
    <PessoaForm
      grupos={lista.map((g) => ({
        id: g.id,
        nome: nomeDoGrupo(g.nome, lista.length, pessoa.congregacao?.nome),
      }))}
    />
  );
}
