import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getPerfil } from "@/lib/perfil";

// Página inicial: encaminha cada usuário para o seu painel.
export default function Home() {
  return (
    <Suspense>
      <Redirecionar />
    </Suspense>
  );
}

async function Redirecionar(): Promise<never> {
  const { perfil } = await getPerfil();
  redirect(perfil?.papel === "secretario" ? "/secretario" : "/publicador");
}
