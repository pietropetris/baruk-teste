import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPerfil } from "@/lib/perfil";
import { ehSecretario } from "@/lib/permissoes";
import {
  CarregandoVisao,
  PerfilIndisponivel,
  VisaoRelatorios,
  mesDaUrl,
} from "../_visao/visao-relatorios";

export const metadata: Metadata = { title: "Visão Congregacional" };

export default function SecretarioPage({ searchParams }: PageProps<"/secretario">) {
  return (
    <Suspense fallback={<CarregandoVisao />}>
      <PainelSecretario searchParams={searchParams} />
    </Suspense>
  );
}

async function PainelSecretario({
  searchParams,
}: {
  searchParams: PageProps<"/secretario">["searchParams"];
}) {
  const { userId, perfil, erroPerfil } = await getPerfil();

  // Só redireciona quando o perfil foi lido com sucesso e não é secretário.
  // Se a leitura falhou ou voltou vazia, mostra o motivo em vez de esconder o problema.
  if (erroPerfil || !perfil) {
    return <PerfilIndisponivel userId={userId} erro={erroPerfil?.message} />;
  }
  if (!ehSecretario(perfil)) redirect("/");

  const { mes, hoje } = mesDaUrl((await searchParams).mes);

  return (
    <VisaoRelatorios
      mes={mes}
      hoje={hoje}
      base="/secretario"
      rotulo="Visão Congregacional"
      mostrarObservacoes
    />
  );
}
