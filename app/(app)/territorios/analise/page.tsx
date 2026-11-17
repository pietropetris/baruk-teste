import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAcessoTerritorios } from "@/lib/territorios/acesso";
import { configMapa } from "@/lib/territorios/config";
import { Analise } from "./_componentes/analise";

export const metadata: Metadata = { title: "Análise de territórios" };

// Análise de territórios (migração 048): comissão de serviço, servo de territórios e SGs.
// O banco confere o acesso de novo em analise_atividades e analise_mapa.
export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-96 w-full rounded-2xl" />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const acesso = await getAcessoTerritorios();
  if (!acesso.analise) redirect("/");
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return <Analise config={configMapa()} hoje={hoje} />;
}
