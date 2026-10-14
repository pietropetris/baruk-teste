import { cache } from "react";
import { getPerfil } from "@/lib/perfil";
import type { Grupo, Perfil } from "@/lib/types";

// Regras de acesso do app em um só lugar. Espelham as policies RLS
// (tem_funcao / supervisiona): a UI decide o que mostrar, o banco garante.

export function ehSecretario(perfil: Perfil | null | undefined): boolean {
  return Boolean(perfil?.ativo && perfil.funcoes.includes("secretario"));
}

/** Grupos dos quais o usuário logado é superintendente. */
export const getGruposSupervisionados = cache(async (): Promise<Grupo[]> => {
  const { supabase, userId } = await getPerfil();
  const { data, error } = await supabase
    .from("grupos")
    .select("id, nome, superintendente_id")
    .eq("superintendente_id", userId)
    .order("nome")
    .overrideTypes<Grupo[], { merge: false }>();

  if (error) console.error("Erro ao carregar grupos supervisionados:", error);
  return data ?? [];
});

export const getAcessos = cache(async () => {
  const { perfil } = await getPerfil();
  const grupos = await getGruposSupervisionados();
  return {
    secretario: ehSecretario(perfil),
    superintendente: grupos.length > 0,
  };
});

/** Para onde a página inicial encaminha o usuário. */
export async function paginaInicial(): Promise<string> {
  const { secretario } = await getAcessos();
  return secretario ? "/secretario" : "/publicador";
}
