import { cache } from "react";
import { redirect } from "next/navigation";
import { getPessoa } from "@/lib/pessoa";
import { createClient } from "@/lib/supabase/server";
import type { Grupo, Pessoa } from "@/lib/types";

// Regras de acesso do app em um só lugar. Espelham as policies RLS
// (secretario_da / supervisiona): a UI decide o que mostrar, o banco garante.

export function ehSecretario(pessoa: Pessoa | null | undefined): boolean {
  return Boolean(pessoa?.ativo && pessoa.funcoes.includes("secretario"));
}

/** Secretário, coordenador e SS veem os registros de toda a congregação (ve_registros_da). */
export function veTodosRegistros(pessoa: Pessoa | null | undefined): boolean {
  return Boolean(
    pessoa?.ativo &&
      pessoa.funcoes.some((f) => ["secretario", "coordenador", "superintendente_servico"].includes(f)),
  );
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
  const todos = veTodosRegistros(pessoa);
  return {
    secretario: ehSecretario(pessoa),
    superintendente: grupos.length > 0,
    /**
     * Registros de Publicador: "todos" (secretário, coordenador, SS), "grupo"
     * (superintendente de grupo) ou "proprio" (apenas o seu).
     */
    registros: todos ? "todos" : grupos.length > 0 ? "grupo" : "proprio",
  } as const;
});

/** Para páginas do secretário: redireciona para o início quem não for. */
export async function exigirSecretario() {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa || !ehSecretario(pessoa)) redirect("/");
  return { supabase, pessoa };
}

/**
 * Para Server Actions do secretário: devolve o cliente e a pessoa logada,
 * ou null se não for secretário ativo. (O RLS garante o mesmo no banco.)
 */
export async function secretarioDaAcao() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return null;

  const { data: pessoa } = await supabase
    .from("pessoas")
    .select("id, congregacao_id, funcoes, ativo")
    .eq("usuario_id", userId)
    .eq("ativo", true)
    .maybeSingle<Pick<Pessoa, "id" | "congregacao_id" | "funcoes" | "ativo">>();

  if (!pessoa || !pessoa.funcoes.includes("secretario")) return null;
  return { supabase, pessoa };
}

/** Mensagem legível para erros do banco (triggers usam RAISE EXCEPTION). */
export function mensagemDoBanco(
  error: { code?: string; message: string },
  padrao: string,
): string {
  // P0001: raise exception; 23514: check_violation (mensagens escritas por nós).
  if (error.code === "P0001" || error.code === "23514") {
    return error.message.startsWith("new row") ? padrao : error.message;
  }
  if (error.code === "23505") return "Já existe um registro com esses dados.";
  if (error.code === "42501") return "Você não tem permissão para esta alteração.";
  return padrao;
}

/** Para onde a página inicial encaminha o usuário. */
export async function paginaInicial(): Promise<string> {
  const { secretario } = await getAcessos();
  return secretario ? "/secretario" : "/publicador";
}
