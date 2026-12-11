import type { SupabaseClient } from "@supabase/supabase-js";
import { comSegundoFator } from "@/lib/doisfatores";
import type { PessoaLogada } from "@/lib/pessoa";
import { SegurancaForm, type AncioSeguranca } from "./seguranca-form";

/**
 * Segundo fator dos anciãos (migração 045), no painel do coordenador: liga a
 * exigência e mostra quem já cadastrou o app autenticador.
 */
export async function SegurancaDoisFatores({ supabase, pessoa }: { supabase: SupabaseClient; pessoa: PessoaLogada }) {
  const [anciaosRes, congregacaoRes] = await Promise.all([
    supabase
      .from("pessoas")
      .select("id, nome, usuario_id")
      .eq("congregacao_id", pessoa.congregacao_id)
      .eq("ativo", true)
      .or("designacao.eq.anciao,funcoes.neq.{}")
      .not("usuario_id", "is", null)
      .order("nome")
      .overrideTypes<{ id: string; nome: string; usuario_id: string }[], { merge: false }>(),
    supabase
      .from("congregacoes")
      .select("exigir_2fa")
      .eq("id", pessoa.congregacao_id)
      .maybeSingle<{ exigir_2fa: boolean }>(),
  ]);
  if (anciaosRes.error) console.error("Erro ao carregar os anciãos:", anciaosRes.error);

  const anciaos = anciaosRes.data ?? [];
  // Lido pela API de administração, depois de conferir que quem vê é o coordenador.
  const com = await comSegundoFator(anciaos.map((a) => a.usuario_id));
  const lista: AncioSeguranca[] = anciaos.map((a) => ({
    id: a.id,
    nome: a.nome,
    cadastrado: com.has(a.usuario_id),
    voce: a.id === pessoa.id,
  }));

  return <SegurancaForm exigido={congregacaoRes.data?.exigir_2fa ?? false} anciaos={lista} />;
}
