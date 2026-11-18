import "server-only";
import { cache } from "react";
import { getPessoa } from "@/lib/pessoa";
import type { AreaDesignacoes, Evento, Parte, PessoaDesignavel } from "./tipos";

// Dados das designações da congregação da pessoa logada (migração 025).
// Todos da congregação leem; quem edita cada área vem de
// minhas_areas_designacoes (as mesmas regras que o banco usa ao gravar).

/** Áreas das designações que o login edita (menu, abas e páginas). */
export const getAreasDesignacoes = cache(async (): Promise<Set<AreaDesignacoes>> => {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return new Set();
  const { data, error } = await supabase.rpc("minhas_areas_designacoes");
  if (error) console.error("Erro ao carregar as permissões das designações:", error);
  return new Set((data as AreaDesignacoes[] | null) ?? []);
});

/** Pessoas (nome e o necessário para as regras) e as áreas que o login edita. */
export const getBaseDesignacoes = cache(async () => {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return null;
  const [pessoasRes, areas] = await Promise.all([supabase.rpc("pessoas_designaveis"), getAreasDesignacoes()]);
  if (pessoasRes.error) throw new Error(`Erro ao carregar as pessoas: ${pessoasRes.error.message}`);
  const pessoas = (pessoasRes.data as PessoaDesignavel[] | null) ?? [];
  return { supabase, congregacaoId: pessoa.congregacao_id, pessoas, areas };
});

export type Semana = {
  evento: Evento;
  superintendente: string | null;
  /** Horário personalizado da reunião do meio de semana ("19:30"), só na reunião especial (migração 035). */
  horarioMeio: string | null;
  /** O mesmo para a reunião do fim de semana. */
  horarioFim: string | null;
  /** Dia da assembleia (migração 054); as saídas de campo desse dia ficam anuladas. */
  assembleiaData: string | null;
  partes: Parte[];
};

/** Evento e partes (reuniões e apoio) de uma semana. */
export const getSemana = cache(async (semana: string): Promise<Semana> => {
  const base = await getBaseDesignacoes();
  if (!base) return { evento: "normal", superintendente: null, horarioMeio: null, horarioFim: null, assembleiaData: null, partes: [] };
  const { supabase, congregacaoId } = base;
  const [semanaRes, partesRes] = await Promise.all([
    supabase
      .from("semanas_reuniao")
      .select("evento, superintendente_nome, horario_meio, horario_fim, assembleia_data")
      .eq("congregacao_id", congregacaoId)
      .eq("semana", semana)
      .maybeSingle<{
        evento: Evento;
        superintendente_nome: string | null;
        horario_meio: string | null;
        horario_fim: string | null;
        assembleia_data: string | null;
      }>(),
    supabase
      .from("partes_reuniao")
      .select("id, reuniao, secao, ordem, tipo, tema, minutos, designado_id, ajudante_id, nome_externo")
      .eq("congregacao_id", congregacaoId)
      .eq("semana", semana)
      .order("ordem")
      .overrideTypes<Parte[], { merge: false }>(),
  ]);
  const erro = semanaRes.error ?? partesRes.error;
  if (erro) throw new Error(`Erro ao carregar as designações: ${erro.message}`);
  return {
    evento: semanaRes.data?.evento ?? "normal",
    superintendente: semanaRes.data?.superintendente_nome ?? null,
    horarioMeio: semanaRes.data?.horario_meio?.slice(0, 5) ?? null,
    horarioFim: semanaRes.data?.horario_fim?.slice(0, 5) ?? null,
    assembleiaData: semanaRes.data?.assembleia_data ?? null,
    partes: partesRes.data ?? [],
  };
});

/** Quantas vezes cada pessoa fez apoio (indicador, som, microfone) entre duas semanas. */
export async function apoioRecente(desde: string, ate: string): Promise<Map<string, number>> {
  const base = await getBaseDesignacoes();
  if (!base) return new Map();
  const { data, error } = await base.supabase
    .from("partes_reuniao")
    .select("designado_id")
    .eq("congregacao_id", base.congregacaoId)
    .eq("secao", "apoio")
    .gte("semana", desde)
    .lt("semana", ate)
    .overrideTypes<{ designado_id: string | null }[], { merge: false }>();
  if (error) console.error("Erro ao carregar o histórico de apoio:", error);
  const mapa = new Map<string, number>();
  for (const { designado_id: id } of data ?? []) if (id) mapa.set(id, (mapa.get(id) ?? 0) + 1);
  return mapa;
}

/** O que as páginas das designações recebem de getBaseDesignacoes (não nulo). */
export type BaseDesignacoes = NonNullable<Awaited<ReturnType<typeof getBaseDesignacoes>>>;
