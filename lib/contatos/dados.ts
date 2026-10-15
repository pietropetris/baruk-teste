import { nomeDoGrupo } from "@/lib/grupos";
import type { createClient } from "@/lib/supabase/server";
import type { Contato } from "@/lib/types";
import { SELECT_CONTATO, type PessoaContato } from "./lista";

type Cliente = Awaited<ReturnType<typeof createClient>>;

type Linha = {
  id: string;
  nome: string;
  grupo_id: number | null;
  contatos: Contato | null;
};

/**
 * Pessoas ativas da congregação (ou as escolhidas, mesmo desativadas) com os
 * contatos. Só o secretário lê `contatos` (RLS); para os demais vem vazio.
 */
export async function carregarListaContatos(
  supabase: Cliente,
  congregacao: { id: number; nome: string | null },
  ids?: string[],
): Promise<PessoaContato[]> {
  let consulta = supabase
    .from("pessoas")
    .select(`id, nome, grupo_id, contatos(${SELECT_CONTATO})`)
    .eq("congregacao_id", congregacao.id)
    .order("nome");
  consulta = ids ? consulta.in("id", ids) : consulta.eq("ativo", true);

  const [pessoasRes, gruposRes] = await Promise.all([
    consulta.overrideTypes<Linha[], { merge: false }>(),
    supabase
      .from("grupos")
      .select("id, nome")
      .eq("congregacao_id", congregacao.id)
      .overrideTypes<{ id: number; nome: string }[], { merge: false }>(),
  ]);
  if (pessoasRes.error) throw new Error(`Erro ao carregar contatos: ${pessoasRes.error.message}`);

  const grupos = gruposRes.data ?? [];
  const nomeGrupo = new Map(
    grupos.map((g) => [g.id, nomeDoGrupo(g.nome, grupos.length, congregacao.nome)]),
  );

  return (pessoasRes.data ?? []).map((p) => ({
    id: p.id,
    nome: p.nome,
    grupo: p.grupo_id ? (nomeGrupo.get(p.grupo_id) ?? null) : null,
    contato: p.contatos,
  }));
}
