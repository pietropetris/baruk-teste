import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPessoa } from "@/lib/pessoa";
import { ehSecretario } from "@/lib/permissoes";
import { CadastroIndisponivel } from "../_visao/cadastro-indisponivel";
import {
  CarregandoVisao,
  VisaoRelatorios,
  mesDaUrl,
  modoDaUrl,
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
  const { userId, pessoa, erroPessoa } = await getPessoa();

  // Só redireciona quando o cadastro foi lido com sucesso e não é secretário.
  // Se a leitura falhou ou voltou vazia, mostra o motivo em vez de esconder o problema.
  if (erroPessoa || !pessoa) {
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  if (!ehSecretario(pessoa)) redirect("/");

  const params = await searchParams;
  const { mes, hoje } = mesDaUrl(params.mes);

  return (
    <VisaoRelatorios
      mes={mes}
      hoje={hoje}
      modo={modoDaUrl(params.modo)}
      base="/secretario"
      rotulo="Visão Congregacional"
      congregacaoId={pessoa.congregacao_id}
      mostrarObservacoes
      permiteLancar
    />
  );
}
