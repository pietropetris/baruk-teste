import { cache } from "react";
import { getPessoa } from "@/lib/pessoa";
import type { Grupo, Pessoa } from "@/lib/types";

// Regras de acesso do app em um só lugar. Espelham as policies RLS
// (secretario_da / supervisiona): a UI decide o que mostrar, o banco garante.

export function ehSecretario(pessoa: Pessoa | null | undefined): boolean {
  return Boolean(pessoa?.ativo && pessoa.funcoes.includes("secretario"));
}

/** Grupos dos quais a pessoa logada é superintendente. */
export const getGruposSupervisionados = cache(async (): Promise<Grupo[]> => {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return [];

  const { data, error } = await supabase
    .from("grupos")
    .select("id, nome, superintendente_id")
    .eq("superintendente_id", pessoa.id)
    .order("nome")
    .overrideTypes<Grupo[], { merge: false }>();

  if (error) console.error("Erro ao carregar grupos supervisionados:", error);
  return data ?? [];
});

export const getAcessos = cache(async () => {
  const { pessoa } = await getPessoa();
  const grupos = await getGruposSupervisionados();
  return {
    secretario: ehSecretario(pessoa),
    superintendente: grupos.length > 0,
  };
});

/** Para onde a página inicial encaminha o usuário. */
export async function paginaInicial(): Promise<string> {
  const { secretario } = await getAcessos();
  return secretario ? "/secretario" : "/publicador";
}
