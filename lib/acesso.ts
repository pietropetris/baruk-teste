import "server-only";
import { headers } from "next/headers";
import { formatarDataHora } from "@/lib/mes";
import { createAdminClient } from "@/lib/supabase/admin";
import type { EstadoAcesso } from "@/lib/types";

// Logins das pessoas (convite e situação). Usa a chave secreta: só chame
// depois de conferir, com o cliente normal, que quem pede tem permissão.

type Usuario = { email?: string; invited_at?: string; last_sign_in_at?: string };

function estadoDoUsuario(u: Usuario): EstadoAcesso {
  if (!u.last_sign_in_at) {
    return {
      tipo: "convite-pendente",
      email: u.email ?? "",
      convidadoEm: u.invited_at ? formatarDataHora(u.invited_at) : null,
    };
  }
  return { tipo: "ativo", email: u.email ?? "", ultimoAcesso: formatarDataHora(u.last_sign_in_at) };
}

/** Situação do login de uma pessoa (e-mail e último acesso ficam em auth.users). */
export async function estadoDoAcesso(usuarioId: string | null): Promise<EstadoAcesso> {
  if (!usuarioId) return { tipo: "sem-acesso" };

  const { data, error } = await createAdminClient().auth.admin.getUserById(usuarioId);
  if (error || !data.user) {
    console.error("Erro ao consultar login:", error?.status, error?.message);
    return { tipo: "ativo", email: "(e-mail indisponível)", ultimoAcesso: null };
  }
  return estadoDoUsuario(data.user);
}

/** Situação dos logins de várias pessoas, numa leitura só da lista de logins. */
export async function estadosDosAcessos(usuarioIds: string[]): Promise<Map<string, EstadoAcesso>> {
  const procurados = new Set(usuarioIds);
  const estados = new Map<string, EstadoAcesso>();
  if (procurados.size === 0) return estados;

  const admin = createAdminClient();
  const porPagina = 1000;
  for (let pagina = 1; estados.size < procurados.size; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: porPagina });
    if (error) {
      console.error("Erro ao listar logins:", error.status, error.message);
      break;
    }
    for (const u of data.users) if (procurados.has(u.id)) estados.set(u.id, estadoDoUsuario(u));
    if (data.users.length < porPagina) break;
  }
  return estados;
}

/** Endereço do app de onde a pessoa está usando (vale para localhost, IP da rede e produção). */
export async function origemDoApp() {
  const h = await headers();
  const origem = h.get("origin");
  if (origem) return origem;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const protocolo = h.get("x-forwarded-proto") ?? "http";
  return `${protocolo}://${host}`;
}

/**
 * Envia o convite por e-mail e liga o novo login à pessoa (que ainda não pode
 * ter login). Devolve a mensagem de erro, ou null se deu certo.
 */
export async function enviarConvite(pessoa: { id: string; nome: string }, email: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${await origemDoApp()}/auth/confirmar`,
    data: { nome: pessoa.nome },
  });

  if (error || !data.user) {
    console.error("Erro ao convidar:", error?.status, error?.code, error?.message);
    if (error?.code === "email_exists" || error?.status === 422) {
      return "Este e-mail já está em uso por outro login.";
    }
    if (error?.status === 429) return "Limite de envio de e-mails atingido. Tente novamente mais tarde.";
    return "Não foi possível enviar o convite.";
  }

  // Liga o login à pessoa (só se ninguém tiver ligado outro nesse meio-tempo).
  const { data: ligada, error: erroLigar } = await admin
    .from("pessoas")
    .update({ usuario_id: data.user.id })
    .eq("id", pessoa.id)
    .is("usuario_id", null)
    .select("id")
    .maybeSingle();

  if (erroLigar || !ligada) {
    console.error("Erro ao ligar login à pessoa:", erroLigar);
    await admin.auth.admin.deleteUser(data.user.id);
    return "Não foi possível concluir o convite. Tente novamente.";
  }
  return null;
}
