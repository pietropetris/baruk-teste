import { Suspense } from "react";
import type { Metadata } from "next";
import { exigirSecretario } from "@/lib/permissoes";
import { Registro } from "../../../_registros/registro";

export const metadata: Metadata = { title: "Registro de Publicador" };

export default function SecretarioRegistroPage({
  params,
  searchParams,
}: PageProps<"/secretario/registros/[id]">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {Promise.all([params, searchParams]).then(([{ id }, { ano }]) => (
        <Conteudo id={id} anoParam={ano} />
      ))}
    </Suspense>
  );
}

async function Conteudo({ id, anoParam }: { id: string; anoParam: string | string[] | undefined }) {
  await exigirSecretario();
  return <Registro id={id} anoParam={anoParam} base="/secretario/registros" />;
}
