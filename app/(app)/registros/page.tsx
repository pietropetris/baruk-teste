import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAcessos } from "@/lib/permissoes";
import { ListaRegistros } from "../_registros/lista-registros";

export const metadata: Metadata = { title: "Registros de Publicador" };

// Coordenador, SS, superintendentes de grupo e publicadores. O secretário
// usa a aba "Registros" da área dele.
export default function RegistrosPage({ searchParams }: PageProps<"/registros">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/registros">["searchParams"] }) {
  const { secretario } = await getAcessos();
  if (secretario) redirect("/secretario/registros");
  return <ListaRegistros searchParams={searchParams} base="/registros" />;
}
