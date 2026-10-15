import { Suspense } from "react";
import type { Metadata } from "next";
import { Registro } from "../../_registros/registro";

export const metadata: Metadata = { title: "Registro de Publicador" };

export default function RegistroPage({ params, searchParams }: PageProps<"/registros/[id]">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {Promise.all([params, searchParams]).then(([{ id }, { ano }]) => (
        <Registro id={id} anoParam={ano} base="/registros" />
      ))}
    </Suspense>
  );
}
