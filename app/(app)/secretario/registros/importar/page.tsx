import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import type { PessoaExistente } from "@/lib/importacao/casamento";
import { Importador } from "./importador";

export const metadata: Metadata = { title: "Importar registros" };

export default function ImportarRegistrosPage() {
  return (
    <div className="space-y-5">
      <Link
        href="/secretario/registros"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Registros de Publicador
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Importar registros</h1>
        <p className="mt-1 text-sm text-slate-500">
          Histórico de quem vem de outra congregação (JSON exportado pelo Baruk) ou de planilhas
          antigas (CSV no formato da exportação). Nada é gravado antes da sua confirmação.
        </p>
      </div>
      <Suspense fallback={<div className="skeleton h-64 rounded-2xl" />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  const { supabase, pessoa } = await exigirSecretario();
  const { data } = await supabase
    .from("pessoas")
    .select("id, nome, data_nascimento, ativo")
    .eq("congregacao_id", pessoa.congregacao_id)
    .order("nome")
    .overrideTypes<PessoaExistente[], { merge: false }>();

  return <Importador existentes={data ?? []} />;
}
