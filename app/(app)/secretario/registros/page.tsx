import { Suspense } from "react";
import type { Metadata } from "next";
import { exigirSecretario } from "@/lib/permissoes";
import { ListaRegistros } from "../../_registros/lista-registros";

export const metadata: Metadata = { title: "Registros de Publicador" };

export default function SecretarioRegistrosPage({
  searchParams,
}: PageProps<"/secretario/registros">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Conteudo searchParams={searchParams} />
    </Suspense>
  );
}

async function Conteudo({
  searchParams,
}: {
  searchParams: PageProps<"/secretario/registros">["searchParams"];
}) {
  await exigirSecretario();
  return <ListaRegistros searchParams={searchParams} base="/secretario/registros" exportavel />;
}
