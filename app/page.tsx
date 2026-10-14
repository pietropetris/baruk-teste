import { Suspense } from "react";
import { redirect } from "next/navigation";
import { paginaInicial } from "@/lib/permissoes";

// Página inicial: encaminha cada usuário para o seu painel.
export default function Home() {
  return (
    <Suspense>
      <Redirecionar />
    </Suspense>
  );
}

async function Redirecionar(): Promise<never> {
  redirect(await paginaInicial());
}
