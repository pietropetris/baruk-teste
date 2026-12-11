import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseTP } from "@/lib/tp/dados";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Equipamentos } from "../../campo/_componentes/equipamentos";

export const metadata: Metadata = { title: "Carrinhos, displays e mesas" };

export default function Pagina() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const tp = await getBaseTP();
  if (!tp) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Carrinhos, displays e mesas</h1>
        <p className="mt-1 text-sm text-slate-500">
          O superintendente de serviço cadastra conforme a quantia real. Em manutenção, a unidade fica indisponível para
          os horários.
        </p>
      </div>
      <Equipamentos equipamentos={tp.equipamentos} grupos={tp.grupos} perm={tp.perm} />
    </div>
  );
}
