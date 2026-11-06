import { cache } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Congregacao, Pessoa } from "@/lib/types";

export type PessoaLogada = Pessoa & { congregacao: Congregacao | null };

// Busca o usuário logado e a pessoa ligada ao login (com a congregação).
// Memoizado por requisição, então layout e página podem chamar sem duplicar consultas.
export const getPessoa = cache(async () => {
  // Depende do usuário e do relógio (getClaims usa Date.now()): fica fora da
  // pré-renderização. Com cacheComponents, isto substitui `dynamic = 'force-dynamic'`.
  await io();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) redirect("/login");

  // maybeSingle: 0 linhas vira pessoa = null sem erro (login sem cadastro ligado,
  // cadastro inativo ou RLS bloqueou).
  const { data: pessoa, error } = await supabase
    .from("pessoas")
    .select(
      "id, nome, designacao, pioneiro_regular, pioneiro_especial, missionario_campo, funcoes, grupo_id, ativo, congregacao_id, congregacao:congregacoes!pessoas_congregacao_id_fkey(id, nome)",
    )
    .eq("usuario_id", userId)
    .eq("ativo", true)
    .maybeSingle<PessoaLogada>();

  if (error) console.error("Erro ao carregar pessoa:", error.code, error.message);

  return { supabase, userId, pessoa, erroPessoa: error };
});
