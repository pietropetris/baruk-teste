import { Suspense } from "react";
import type { Metadata } from "next";
import { getPessoa } from "@/lib/pessoa";
import { servicoIntegral } from "@/lib/types";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { DiarioHoras } from "./diario-horas";

export const metadata: Metadata = { title: "Registrar horas" };

/**
 * Diário de horas. Os lançamentos ficam só no aparelho (lib/diario.ts); o
 * servidor só informa quem é a pessoa e se é pioneira pelo cadastro. A página
 * abre sem internet pelo service worker (public/sw.js).
 */
export default function HorasPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const { userId, pessoa, erroPessoa } = await getPessoa();
  if (erroPessoa || !pessoa) return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  return <DiarioHoras pessoaId={pessoa.id} servicoIntegral={servicoIntegral(pessoa)} />;
}
