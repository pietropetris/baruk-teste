import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import { Familias } from "./familias";

export const metadata: Metadata = { title: "Famílias" };

export default function FamiliasPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/secretario/pessoas"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Pessoas da Congregação
      </Link>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Famílias</h1>
        <p className="mt-1 text-sm text-slate-500">
          Cônjuges, pais, filhos, irmãos… Nas partes do ministério, irmão e irmã só fazem uma parte juntos se forem da
          mesma família.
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
  const [familiasRes, membrosRes, pessoasRes] = await Promise.all([
    supabase
      .from("familias")
      .select("id, nome")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<{ id: number; nome: string }[], { merge: false }>(),
    supabase.from("familias_membros").select("pessoa_id, familia_id").overrideTypes<
      { pessoa_id: string; familia_id: number }[],
      { merge: false }
    >(),
    supabase
      .from("pessoas")
      .select("id, nome")
      .eq("congregacao_id", pessoa.congregacao_id)
      .eq("ativo", true)
      .order("nome")
      .overrideTypes<{ id: string; nome: string }[], { merge: false }>(),
  ]);
  const erro = familiasRes.error ?? membrosRes.error ?? pessoasRes.error;
  if (erro) throw new Error(`Erro ao carregar as famílias: ${erro.message}`);

  return (
    <Familias
      familias={familiasRes.data ?? []}
      pessoas={pessoasRes.data ?? []}
      membros={Object.fromEntries((membrosRes.data ?? []).map((m) => [m.pessoa_id, m.familia_id]))}
    />
  );
}
