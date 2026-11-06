import { Suspense } from "react";
import type { Metadata } from "next";
import { ordenarSaidas, type Saida } from "@/lib/designacoes/campo";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import { semanaDaUrl } from "@/lib/designacoes/semana";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Cabecalho } from "../_componentes/cabecalho";
import { Campo } from "../_componentes/campo";

export const metadata: Metadata = { title: "Reuniões de campo" };

export default function CampoPage({ searchParams }: PageProps<"/designacoes/campo">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ semana }) => (
        <Conteudo semanaParam={semana} />
      ))}
    </Suspense>
  );
}

async function Conteudo({ semanaParam }: { semanaParam: string | string[] | undefined }) {
  const base = await getBaseDesignacoes();
  if (!base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  // Depois de carregar o cadastro (leitura dinâmica): a semana padrão usa a data de hoje.
  const semana = semanaDaUrl(semanaParam);
  const { supabase, congregacaoId } = base;
  const [saidasRes, designacoesRes] = await Promise.all([
    supabase
      .from("saidas_campo")
      .select("id, dia_semana, horario, local, alternancia_inicio, alternancia_local, dirigente_fixo_id")
      .eq("congregacao_id", congregacaoId)
      .overrideTypes<Saida[], { merge: false }>(),
    supabase
      .from("designacoes_campo")
      .select("saida_id, dirigente_id")
      .eq("congregacao_id", congregacaoId)
      .eq("semana", semana)
      .overrideTypes<{ saida_id: number; dirigente_id: string | null }[], { merge: false }>(),
  ]);
  const erro = saidasRes.error ?? designacoesRes.error;
  if (erro) throw new Error(`Erro ao carregar as reuniões de campo: ${erro.message}`);

  return (
    <div className="space-y-5">
      <Cabecalho titulo="Reuniões de campo" caminho="/designacoes/campo" semana={semana} />
      <Campo
        key={semana}
        semana={semana}
        saidas={ordenarSaidas(saidasRes.data ?? [])}
        dirigentes={Object.fromEntries((designacoesRes.data ?? []).map((d) => [d.saida_id, d.dirigente_id]))}
        pessoas={base.pessoas}
        podeEditar={base.areas.has("campo")}
      />
    </div>
  );
}
