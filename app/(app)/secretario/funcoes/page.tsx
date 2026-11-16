import { Suspense } from "react";
import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { exigirSecretario } from "@/lib/permissoes";
import { SecaoAdministracao } from "../../_administracao/secao";

export const metadata: Metadata = { title: "Funções" };

// Aba Funções da Visão Congregacional: administração de funções na congregação
// (funções, superintendentes de grupo, servos, editores e histórico). O
// coordenador e o SS que não são secretário usam /administracao.
export default function FuncoesPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Funcoes />
    </Suspense>
  );
}

async function Funcoes() {
  const { supabase, pessoa } = await exigirSecretario();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          <ShieldCheck className="size-6 text-primaria-600" />
          Administração de Funções na Congregação
        </h1>
        <p className="mt-1 text-sm text-slate-500">Funções, superintendentes de grupo e histórico.</p>
      </div>
      <SecaoAdministracao supabase={supabase} pessoa={pessoa} />
    </div>
  );
}
