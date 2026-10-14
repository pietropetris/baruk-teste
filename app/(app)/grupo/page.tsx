import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPessoa } from "@/lib/pessoa";
import { getGruposSupervisionados } from "@/lib/permissoes";
import { CarregandoVisao, VisaoRelatorios, mesDaUrl } from "../_visao/visao-relatorios";

export const metadata: Metadata = { title: "Meu Grupo" };

export default function GrupoPage({ searchParams }: PageProps<"/grupo">) {
  return (
    <Suspense fallback={<CarregandoVisao />}>
      <PainelGrupo searchParams={searchParams} />
    </Suspense>
  );
}

async function PainelGrupo({
  searchParams,
}: {
  searchParams: PageProps<"/grupo">["searchParams"];
}) {
  const { pessoa } = await getPessoa();
  const grupos = await getGruposSupervisionados();
  if (!pessoa || grupos.length === 0) redirect("/");

  const { mes, hoje } = mesDaUrl((await searchParams).mes);

  return (
    <VisaoRelatorios
      mes={mes}
      hoje={hoje}
      base="/grupo"
      rotulo={grupos.map((g) => g.nome).join(" · ")}
      congregacaoId={pessoa.congregacao_id}
      grupos={grupos}
    />
  );
}
