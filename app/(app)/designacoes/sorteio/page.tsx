import { Suspense } from "react";
import type { Metadata } from "next";
import { getBaseDesignacoes } from "@/lib/designacoes/dados";
import { deslocarSemana, semanaAtual } from "@/lib/designacoes/semana";
import type { AreaSorteio } from "@/lib/designacoes/sorteio";
import { getPessoa } from "@/lib/pessoa";
import { CadastroIndisponivel } from "../../_visao/cadastro-indisponivel";
import { Sorteio } from "../_componentes/sorteio";
import { HistoricoSorteio } from "../_componentes/sorteio-historico";

export const metadata: Metadata = { title: "Sorteio das designações" };

export default function SorteioPage() {
  return (
    <Suspense fallback={<div className="skeleton h-96 rounded-2xl" />}>
      <Conteudo />
    </Suspense>
  );
}

async function Conteudo() {
  const base = await getBaseDesignacoes();
  if (!base) {
    const { userId, erroPessoa } = await getPessoa();
    return <CadastroIndisponivel userId={userId} erro={erroPessoa?.message} />;
  }
  const areas = (["meio_semana", "fim_semana", "indicadores", "campo"] as AreaSorteio[]).filter((a) =>
    base.areas.has(a),
  );
  if (areas.length === 0) {
    return (
      <div className="space-y-5">
        <h1 className="text-3xl font-bold tracking-tight">Sorteio das designações</h1>
        <p className="card px-5 py-8 text-center text-sm text-slate-500">
          Só quem monta as designações (coordenador, superintendente de serviço e editores) faz o sorteio.
        </p>
      </div>
    );
  }

  const { data, error } = await base.supabase
    .from("saidas_campo")
    .select("id, dirigente_fixo_id, encontro_dirigente_fixo_id, dia_semana, horario")
    .eq("congregacao_id", base.congregacaoId)
    .order("dia_semana")
    .order("horario")
    .overrideTypes<
      {
        id: number;
        dirigente_fixo_id: string | null;
        encontro_dirigente_fixo_id: string | null;
        dia_semana: number;
        horario: string;
      }[],
      { merge: false }
    >();
  if (error) throw new Error(`Erro ao carregar as saídas de campo: ${error.message}`);

  // Semanas que já têm designações (cartão bege na escolha das semanas).
  const atual = semanaAtual();
  const { data: partes, error: erroPartes } = await base.supabase
    .from("partes_reuniao")
    .select("semana")
    .eq("congregacao_id", base.congregacaoId)
    .gte("semana", atual)
    .lte("semana", deslocarSemana(atual, 60))
    .neq("secao", "apoio")
    .not("designado_id", "is", null)
    .limit(3000)
    .overrideTypes<{ semana: string }[], { merge: false }>();
  if (erroPartes) console.error("Erro ao carregar as semanas com designações:", erroPartes.message);
  const comDesignacoes = [...new Set((partes ?? []).map((p) => p.semana))];

  return (
    <div className="space-y-5">
      <Sorteio
        atual={atual}
        comDesignacoes={comDesignacoes}
        areas={areas}
        pessoas={base.pessoas}
        saidas={(data ?? []).map((s) => ({
          ...s,
          dirigente_fixo_id: s.dirigente_fixo_id ?? s.encontro_dirigente_fixo_id,
        }))}
      />
      <Suspense fallback={null}>
        <HistoricoSorteio />
      </Suspense>
    </div>
  );
}
