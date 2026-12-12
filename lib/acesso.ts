import "server-only";
import { headers } from "next/headers";
import { formatarDataHora } from "@/lib/mes";
import { lerConfigEmail } from "@/lib/notificacoes/config";
import { criarCorreio } from "@/lib/notificacoes/envio";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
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

const escapar = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Mensagem para o erro do Supabase ao criar o convite (null se não houve erro). */
function erroDoConvite(error: { status?: number; code?: string; message?: string } | null): string | null {
  if (!error) return null;
  console.error("Erro ao convidar:", error.status, error.code, error.message);
  if (error.code === "email_exists" || error.status === 422) return "Este e-mail já está em uso por outro login.";
  if (error.status === 429) return "Limite de envio de e-mails atingido. Tente novamente mais tarde.";
  return "Não foi possível enviar o convite.";
}

/**
 * Cria o login convidado. O Supabase só gera o link (generateLink); o texto do
 * e-mail mora aqui. Com SMTP configurado (painel de Integrações ou SMTP_* no
 * ambiente), o Baruk envia o e-mail, em português e com o remetente da
 * instalação. Sem SMTP, nada é enviado: o link volta para quem convidou copiar
 * e mandar à pessoa (o e-mail embutido do Supabase só entrega à equipe do
 * projeto). Devolve o id do novo login (e o link, sem SMTP), ou a mensagem de erro.
 */
async function criarConvite(
  pessoa: { nome: string },
  email: string,
): Promise<{ usuarioId: string; link: string | null } | { erro: string }> {
  const admin = createAdminClient();
  const origem = await origemDoApp();
  const smtp = await lerConfigEmail();

  const { data, error } = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { data: { nome: pessoa.nome }, redirectTo: `${origem}/auth/confirmar` },
  });
  const erro = erroDoConvite(error);
  if (erro || !data?.user || !data.properties?.hashed_token) {
    return { erro: erro ?? "Não foi possível gerar o convite." };
  }

  const link = `${origem}/auth/confirmar?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=invite`;
  if (!smtp) return { usuarioId: data.user.id, link };
  try {
    await criarCorreio(smtp).sendMail({
      from: smtp.remetente,
      to: email,
      subject: "Convite para o Baruk",
      text: `Olá, ${pessoa.nome}!

Você foi convidado para acessar o Baruk, o aplicativo da sua congregação. Abra o link abaixo para definir sua senha e entrar:

${link}

Se você não esperava este convite, ignore esta mensagem.`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1e293b;max-width:480px">
<p>Olá, ${escapar(pessoa.nome)}!</p>
<p>Você foi convidado para acessar o Baruk, o aplicativo da sua congregação. Toque no botão para definir sua senha e entrar.</p>
<p><a href="${escapar(link)}" style="display:inline-block;background:#173d35;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">Aceitar convite</a></p>
<p style="font-size:12px;color:#64748b">Se você não esperava este convite, ignore esta mensagem.</p>
</div>`,
    });
  } catch (e) {
    console.error("Erro ao enviar o e-mail do convite:", (e as Error).message);
    await admin.auth.admin.deleteUser(data.user.id);
    return { erro: "Não foi possível enviar o e-mail do convite. Confira a configuração de e-mail (SMTP)." };
  }
  return { usuarioId: data.user.id, link: null };
}

export type ResultadoConvite = { erro: string } | { link: string | null; jaTinhaLogin?: true };

/**
 * Login de um administrador da instalação com este e-mail que ainda não está
 * ligado a nenhuma pessoa (ou null). Ele usa o Baruk com a mesma conta.
 */
async function loginDeAdministrador(email: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data: administradores } = await admin.from("administradores").select("usuario_id");
  for (const { usuario_id } of (administradores ?? []) as { usuario_id: string }[]) {
    const { data } = await admin.auth.admin.getUserById(usuario_id);
    if (data.user?.email?.toLowerCase() !== email.toLowerCase()) continue;
    const { data: ligada } = await admin.from("pessoas").select("id").eq("usuario_id", usuario_id).maybeSingle();
    return ligada ? null : usuario_id;
  }
  return null;
}

/** Liga um login a uma pessoa que ainda não tem (false se não conseguiu). */
export async function ligarLogin(pessoaId: string, usuarioId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("pessoas")
    .update({ usuario_id: usuarioId })
    .eq("id", pessoaId)
    .is("usuario_id", null)
    .select("id")
    .maybeSingle();
  if (error) console.error("Erro ao ligar login à pessoa:", error.code, error.message);
  return Boolean(data);
}

/**
 * Cria o convite e liga o novo login à pessoa (que ainda não pode ter login).
 * Devolve o erro, ou o link para copiar (só quando o e-mail do Baruk não está
 * configurado; com e-mail, o convite já foi enviado e o link é null). Se o
 * e-mail é o de um administrador da instalação, liga o login que já existe
 * (jaTinhaLogin): um e-mail não pode ter dois logins.
 */
export async function enviarConvite(pessoa: { id: string; nome: string }, email: string): Promise<ResultadoConvite> {
  const existente = await loginDeAdministrador(email);
  if (existente) {
    // Este login nunca é apagado aqui, nem se a ligação falhar.
    if (await ligarLogin(pessoa.id, existente)) return { link: null, jaTinhaLogin: true };
    return { erro: "Não foi possível ligar o login à pessoa. Tente novamente." };
  }

  const convite = await criarConvite(pessoa, email);
  if ("erro" in convite) return { erro: convite.erro };

  // Liga o login à pessoa (só se ninguém tiver ligado outro nesse meio-tempo).
  if (!(await ligarLogin(pessoa.id, convite.usuarioId))) {
    await createAdminClient().auth.admin.deleteUser(convite.usuarioId);
    return { erro: "Não foi possível concluir o convite. Tente novamente." };
  }
  return { link: convite.link };
}

/**
 * Reenvia o convite de quem ainda não entrou: o login pendente é apagado e um
 * convite novo é criado para o mesmo e-mail (o link antigo deixa de valer).
 * Só vale para convite pendente: quem já acessou não é tocado (use "Esqueci minha
 * senha"). Quem chama já conferiu a permissão sobre a pessoa.
 */
export async function reenviarConvite(pessoa: {
  id: string;
  nome: string;
  usuario_id: string | null;
}): Promise<ResultadoConvite> {
  if (!pessoa.usuario_id) return { erro: "Esta pessoa não tem convite pendente." };
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(pessoa.usuario_id);
  if (error || !data.user?.email) return { erro: "Não foi possível consultar o convite." };
  if (data.user.last_sign_in_at) {
    return { erro: "Esta pessoa já acessou o app. Se perdeu a senha, use “Esqueci minha senha” no login." };
  }

  // Apagar o login zera pessoas.usuario_id (on delete set null).
  const { error: erroApagar } = await admin.auth.admin.deleteUser(pessoa.usuario_id);
  if (erroApagar) {
    console.error("Erro ao refazer o convite:", erroApagar.status, erroApagar.message);
    return { erro: "Não foi possível reenviar o convite." };
  }
  return enviarConvite({ id: pessoa.id, nome: pessoa.nome }, data.user.email);
}

// Um pedido por e-mail a cada minuto (por instância do servidor): freia quem
// tenta encher a caixa de alguém. O limite do Supabase vale por cima.
const ultimoPedidoDeSenha = new Map<string, number>();

/**
 * Envia o link para redefinir a senha. Não revela se o e-mail tem conta: quem
 * chama mostra sempre a mesma mensagem. Com SMTP configurado, o e-mail é do
 * Baruk (português, remetente da instalação); sem SMTP, usa o do Supabase.
 */
export async function enviarRedefinicaoDeSenha(email: string): Promise<void> {
  const agora = Date.now();
  if (agora - (ultimoPedidoDeSenha.get(email) ?? 0) < 60_000) return;
  ultimoPedidoDeSenha.set(email, agora);
  if (ultimoPedidoDeSenha.size > 500) ultimoPedidoDeSenha.clear();

  const origem = await origemDoApp();
  const smtp = await lerConfigEmail();

  if (!smtp) {
    const { error } = await (await createClient()).auth.resetPasswordForEmail(email, {
      redirectTo: `${origem}/auth/confirmar?type=recovery`,
    });
    if (error) console.error("Erro ao pedir redefinição de senha:", error.status, error.code, error.message);
    return;
  }

  const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "recovery", email });
  if (error || !data?.properties?.hashed_token) {
    // E-mail sem conta é o caso comum (e não deve aparecer para quem pediu).
    if (error?.code !== "user_not_found") console.error("Erro ao gerar a redefinição:", error?.status, error?.code, error?.message);
    return;
  }

  const link = `${origem}/auth/confirmar?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=recovery`;
  try {
    await criarCorreio(smtp).sendMail({
      from: smtp.remetente,
      to: email,
      subject: "Redefinir sua senha do Baruk",
      text: `Recebemos um pedido para redefinir a sua senha do Baruk. Abra o link abaixo para criar uma nova:\n\n${link}\n\nSe não foi você, ignore esta mensagem: a sua senha continua a mesma.`,
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1e293b;max-width:480px">
<p>Recebemos um pedido para redefinir a sua senha do Baruk.</p>
<p><a href="${escapar(link)}" style="display:inline-block;background:#173d35;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">Criar nova senha</a></p>
<p style="font-size:12px;color:#64748b">Se não foi você, ignore esta mensagem: a sua senha continua a mesma.</p>
</div>`,
    });
  } catch (e) {
    console.error("Erro ao enviar o e-mail de redefinição:", (e as Error).message);
  }
}
