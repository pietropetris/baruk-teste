import { cache } from "react";
import { redirect } from "next/navigation";
import { getServos } from "@/lib/notificacoes/servos";
import { getPessoa } from "@/lib/pessoa";
import { createClient } from "@/lib/supabase/server";
import type { Funcao, Grupo, Pessoa } from "@/lib/types";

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

export function ehCoordenador(pessoa: Pessoa | null | undefined): boolean {
  return Boolean(pessoa?.ativo && pessoa.funcoes.includes("coordenador"));
}

export function ehSuperintendenteServico(pessoa: Pessoa | null | undefined): boolean {
  return Boolean(pessoa?.ativo && pessoa.funcoes.includes("superintendente_servico"));
}

/**
 * O login atual é administrador da instalação (tabela administradores,
 * migração 020)? Não depende de ter cadastro numa congregação.
 */
export const ehAdminInstalacao = cache(async (): Promise<boolean> => {
  const { supabase, userId } = await getPessoa();
  const { data, error } = await supabase
    .from("administradores")
    .select("usuario_id")
    .eq("usuario_id", userId)
    .maybeSingle();
  if (error) console.error("Erro ao conferir administrador:", error.code, error.message);
  return Boolean(data);
});

export const getAcessos = cache(async () => {
  const { supabase, pessoa } = await getPessoa();
  const [grupos, adminInstalacao, servos] = await Promise.all([
    getGruposSupervisionados(),
    ehAdminInstalacao(),
    getServos(),
  ]);
  const todos = veTodosRegistros(pessoa);
  const editaTerritorios = todos || servos.includes("servo_territorios");
  // Dirigentes de campo e SGs só veem os territórios (migração 034).
  let veTerritorios = editaTerritorios || grupos.length > 0;
  if (!veTerritorios && pessoa) {
    const { data } = await supabase.rpc("posso_ver_territorios");
    veTerritorios = data === true;
  }
  return {
    secretario: ehSecretario(pessoa),
    coordenador: ehCoordenador(pessoa),
    superintendenteServico: ehSuperintendenteServico(pessoa),
    adminInstalacao,
    superintendente: grupos.length > 0,
    /** Vê os territórios: quem edita, dirigentes de campo e SGs (migrações 028 e 034). */
    territorios: veTerritorios,
    /** Edita os territórios: comissão de serviço e servo de territórios. */
    territoriosEditar: editaTerritorios,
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

/** Para páginas do coordenador (Administração). */
export async function exigirCoordenador() {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa || !ehCoordenador(pessoa)) redirect("/");
  return { supabase, pessoa };
}

/** Para a seção Administração: coordenador ou SS (que designa o servo de publicações). */
export async function exigirAdministracao() {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa || !(ehCoordenador(pessoa) || ehSuperintendenteServico(pessoa))) redirect("/");
  return { supabase, pessoa };
}

/** Para a página do administrador da instalação. */
export async function exigirAdminInstalacao() {
  const { supabase } = await getPessoa();
  if (!(await ehAdminInstalacao())) redirect("/");
  return { supabase };
}

/**
 * Para Server Actions: devolve o cliente e a pessoa logada, ou null se ela
 * não tiver cadastro ativo com uma das funções. (O RLS garante o mesmo no banco.)
 */
export async function funcaoDaAcao(funcoes: Funcao[]) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return null;
  const aal = (claims.claims as { aal?: string }).aal ?? "aal1";

  const exigeFator = aal === "aal2" ? Promise.resolve({ data: false as boolean | null }) : supabase.rpc("exige_segundo_fator");
  const [{ data: pessoa }, { data: precisaDoFator }] = await Promise.all([
    supabase
      .from("pessoas")
      .select("id, congregacao_id, funcoes, ativo")
      .eq("usuario_id", userId)
      .eq("ativo", true)
      .maybeSingle<Pick<Pessoa, "id" | "congregacao_id" | "funcoes" | "ativo">>(),
    exigeFator,
  ]);

  if (!pessoa || !pessoa.funcoes.some((f) => funcoes.includes(f))) return null;
  // Segundo fator exigido e ainda não confirmado nesta sessão (migração 045/046): sem funções.
  if (precisaDoFator === true) return null;
  return { supabase, pessoa };
}

/** Para Server Actions do secretário (null se não for secretário ativo). */
export async function secretarioDaAcao() {
  return funcaoDaAcao(["secretario"]);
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
  // Pergunta antes de acumular funções (trocar_funcao, migração 020).
  if (error.code === "BK001") return error.message;
  return padrao;
}

/** Para onde a página inicial encaminha o usuário. */
export async function paginaInicial(): Promise<string> {
  const { pessoa } = await getPessoa();
  const { secretario, adminInstalacao } = await getAcessos();
  if (secretario) return "/secretario";
  // Administrador da instalação sem cadastro numa congregação.
  if (!pessoa && adminInstalacao) return "/instalacao";
  return "/horas";
}
