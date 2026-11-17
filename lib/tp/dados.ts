import "server-only";
import { cache } from "react";
import { getPessoa } from "@/lib/pessoa";
import type { Equipamento, PermissoesTP, PontoTP } from "./tipos";

/** Dados comuns das telas de testemunho público (migração 053). */
export const getBaseTP = cache(async () => {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return null;
  const [permRes, equipRes, pontosRes, gruposRes] = await Promise.all([
    supabase.rpc("tp_permissoes"),
    supabase
      .from("tp_equipamentos")
      .select("id, tipo, nome, grupo_id, status, motivo")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<Equipamento[], { merge: false }>(),
    supabase.rpc("tp_pontos_lista"),
    supabase
      .from("grupos")
      .select("id, nome")
      .eq("congregacao_id", pessoa.congregacao_id)
      .order("nome")
      .overrideTypes<{ id: number; nome: string }[], { merge: false }>(),
  ]);
  for (const r of [permRes, equipRes, pontosRes, gruposRes]) {
    if (r.error) console.error("Erro ao carregar o testemunho público:", r.error.message);
  }
  return {
    supabase,
    pessoa,
    perm: (permRes.data ?? { equipamentos: false, cadastrar: false, pontos: false, designar: false }) as PermissoesTP,
    equipamentos: equipRes.data ?? [],
    pontos: (pontosRes.data ?? []) as PontoTP[],
    grupos: gruposRes.data ?? [],
  };
});
