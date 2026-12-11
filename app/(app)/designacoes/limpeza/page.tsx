import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import type { GrupoLimpeza } from "@/lib/designacoes/limpeza";
import { deslocarSemana, quantasSemanas, semanaDaUrl } from "@/lib/designacoes/semana";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Cabecalho, RodapeAcoes } from "../_componentes/cabecalho";
import { MaisSemanas, listaSemanas } from "../_componentes/bloco-semana";
import { Limpeza } from "../_componentes/limpeza";
import { LimpezaSemanas } from "../_componentes/limpeza-semanas";

export const metadata: Metadata = { title: "Limpeza do Salão" };

const CAMINHO = "/designacoes/limpeza";

export default function LimpezaPage({ searchParams }: PageProps<"/designacoes/limpeza">) {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      {searchParams.then(({ semana, semanas }) => (
        <Conteudo semanaParam={semana} semanasParam={semanas} />
      ))}
    </Suspense>
  );
}

async function Conteudo({
  semanaParam,
  semanasParam,
}: {
  semanaParam: string | string[] | undefined;
  semanasParam: string | string[] | undefined;
}) {
  const base = await getBaseDesignacoes();
  if (!base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  // Depois de carregar o cadastro (leitura dinâmica): a semana padrão usa a data de hoje.
  const semana = semanaDaUrl(semanaParam);
  const quantas = quantasSemanas(semanasParam);
  const { supabase, congregacaoId } = base;
  const [gruposRes, membrosRes, configRes, excecoesRes] = await Promise.all([
    supabase
      .from("grupos_limpeza")
      .select("id, nome, ordem")
      .eq("congregacao_id", congregacaoId)
      .overrideTypes<GrupoLimpeza[], { merge: false }>(),
    supabase
      .from("grupos_limpeza_membros")
      .select("pessoa_id, grupo_id")
      .overrideTypes<{ pessoa_id: string; grupo_id: number }[], { merge: false }>(),
    supabase
      .from("limpeza_config")
      .select("semana_inicio")
      .eq("congregacao_id", congregacaoId)
      .maybeSingle<{ semana_inicio: string }>(),
    supabase
      .from("limpeza_semanas")
      .select("semana, grupo_id")
      .eq("congregacao_id", congregacaoId)
      .gte("semana", semana)
      .lte("semana", deslocarSemana(semana, Math.max(8, quantas)))
      .overrideTypes<{ semana: string; grupo_id: number }[], { merge: false }>(),
  ]);
  const erro = gruposRes.error ?? membrosRes.error ?? configRes.error ?? excecoesRes.error;
  if (erro) throw new Error(`Erro ao carregar a limpeza: ${erro.message}`);

  return (
    <div className="space-y-5">
      <Cabecalho titulo="Limpeza do Salão" caminho={CAMINHO} semana={semana} semanas={quantas} />
      {quantas > 1 ? (
        <>
          <LimpezaSemanas
            semanas={listaSemanas(semana, quantas)}
            grupos={gruposRes.data ?? []}
            inicio={configRes.data?.semana_inicio ?? null}
            excecoes={(excecoesRes.data ?? []).map((e) => [e.semana, e.grupo_id])}
            podeEditar={base.areas.has("limpeza")}
          />
          <MaisSemanas caminho={CAMINHO} semana={semana} quantas={quantas} />
        </>
      ) : (
        <Limpeza
          semana={semana}
          grupos={gruposRes.data ?? []}
          membros={Object.fromEntries((membrosRes.data ?? []).map((m) => [m.pessoa_id, m.grupo_id]))}
          inicio={configRes.data?.semana_inicio ?? null}
          excecoes={(excecoesRes.data ?? []).map((e) => [e.semana, e.grupo_id])}
          pessoas={base.pessoas}
          podeEditar={base.areas.has("limpeza")}
          linkVariasSemanas={base.areas.has("limpeza") ? `${CAMINHO}?semana=${semana}&semanas=4` : undefined}
        />
      )}
      <div className={quantas === 1 ? "lg:hidden" : undefined}>
        <RodapeAcoes caminho={CAMINHO} semana={semana} semanas={quantas} podeMultiplas={base.areas.has("limpeza")} />
      </div>
    </div>
  );
}
