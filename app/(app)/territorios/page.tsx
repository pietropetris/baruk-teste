import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getPessoa } from "@/lib/pessoa";
import { getAcessos } from "@/lib/permissoes";
import { configMapa } from "@/lib/territorios/config";
import type { Territorio } from "@/lib/territorios/tipos";
import { MapaTerritorios } from "./_componentes/mapa-territorios";

export const metadata: Metadata = { title: "Territórios" };

// Territórios (migração 028; decisões em docs/territorios.md). Etapa 1: os
// limites no mapa, para a comissão de serviço e o servo de territórios.
export default function Pagina() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Territórios</h1>
        <p className="mt-1 text-sm text-slate-500">Limites de cada território no mapa.</p>
      </div>
      <Suspense fallback={<div className="skeleton h-[32rem] w-full rounded-xl" />}>
        <Conteudo />
      </Suspense>
    </div>
  );
}

async function Conteudo() {
  const { supabase, pessoa } = await getPessoa();
  const { territorios: temAcesso } = await getAcessos();
  if (!pessoa || !temAcesso) redirect("/");

  const { data, error } = await supabase.rpc("territorios_mapa");
  if (error) {
    console.error("Erro ao carregar territórios:", error.code, error.message);
    return <p className="card p-5 text-sm text-red-600">Não foi possível carregar os territórios.</p>;
  }

  return <MapaTerritorios territorios={(data ?? []) as Territorio[]} config={configMapa()} />;
}
