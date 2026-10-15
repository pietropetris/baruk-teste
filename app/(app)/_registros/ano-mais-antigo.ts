import type { createClient } from "@/lib/supabase/server";
import { anoDeServico } from "@/lib/mes";

type Cliente = Awaited<ReturnType<typeof createClient>>;

/**
 * Ano de serviço mais antigo com relatório (da congregação ou de uma pessoa),
 * para o seletor de período da exportação. Sem relatórios: o ano atual.
 */
export async function anoMaisAntigo(
  supabase: Cliente,
  congregacaoId: number,
  anoAtual: number,
  pessoaId?: string,
): Promise<number> {
  let consulta = supabase
    .from("relatorios")
    .select("mes")
    .eq("congregacao_id", congregacaoId)
    .order("mes", { ascending: true })
    .limit(1);
  if (pessoaId) consulta = consulta.eq("publicador_id", pessoaId);

  const { data } = await consulta.maybeSingle<{ mes: string }>();
  return data ? Math.min(anoDeServico(data.mes.slice(0, 7)), anoAtual) : anoAtual;
}
