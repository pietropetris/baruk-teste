import { cache } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Perfil } from "@/lib/types";

// Busca o usuário logado e seu perfil. Memoizado por requisição,
// então layout e página podem chamar sem duplicar consultas.
export const getPerfil = cache(async () => {
  // Depende do usuário e do relógio (getClaims usa Date.now()): fica fora da
  // pré-renderização. Com cacheComponents, isto substitui `dynamic = 'force-dynamic'`.
  await io();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) redirect("/login");

  // maybeSingle: 0 linhas vira perfil = null sem erro (ex.: RLS bloqueou ou id divergente).
  const { data: perfil, error } = await supabase
    .from("perfis")
    .select("id, nome, designacao, pioneiro_regular, funcoes, grupo_id, ativo")
    .eq("id", userId)
    .maybeSingle<Perfil>();

  if (error) console.error("Erro ao carregar perfil:", error.code, error.message);

  return { supabase, userId, perfil, erroPerfil: error };
});
