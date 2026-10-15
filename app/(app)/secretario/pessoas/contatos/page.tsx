import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { carregarListaContatos } from "@/lib/contatos/dados";
import { exigirSecretario } from "@/lib/permissoes";
import { ListaContatos } from "./lista-contatos";

export const metadata: Metadata = { title: "Lista de contatos" };

export default function ListaContatosPage() {
  return (
    <div className="space-y-5">
      <Link
        href="/secretario/pessoas"
        className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900"
      >
        <ChevronLeft className="size-4" />
        Pessoas da Congregação
      </Link>
      <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  const { supabase, pessoa } = await exigirSecretario();
  const pessoas = await carregarListaContatos(supabase, {
    id: pessoa.congregacao_id,
    nome: pessoa.congregacao?.nome ?? null,
  });
  return <ListaContatos pessoas={pessoas} />;
}
