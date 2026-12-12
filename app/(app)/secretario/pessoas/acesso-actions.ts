"use server";

import { refresh } from "next/cache";
import { enviarConvite, reenviarConvite } from "@/lib/acesso";
import { funcaoDaAcao } from "@/lib/permissoes";
import { createAdminClient } from "@/lib/supabase/admin";

// Convites e remoção de acesso: secretário (ficha da pessoa) e coordenador
// (Administração → Acessos).

export type AcessoState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
  /** Link do convite para copiar (só quando o e-mail do Baruk não está configurado). */
  link?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type PessoaAcesso = {
  id: string;
  nome: string;
  ativo: boolean;
  usuario_id: string | null;
  funcoes: string[];
};

/**
 * Confere (com o cliente normal, sujeito ao RLS) que quem chama é secretário
 * ou coordenador e que a pessoa é da congregação dele. Só depois o cliente
 * admin é usado.
 */
async function carregar(pessoaId: string) {
  if (!UUID.test(pessoaId)) return { erro: "Pessoa inválida." } as const;

  const ctx = await funcaoDaAcao(["secretario", "coordenador"]);
  if (!ctx)
    return {
      erro: "Apenas o secretário ou o coordenador pode gerenciar acessos.",
    } as const;

  const { data: pessoa } = await ctx.supabase
    .from("pessoas")
    .select("id, nome, ativo, usuario_id, funcoes")
    .eq("id", pessoaId)
    .eq("congregacao_id", ctx.pessoa.congregacao_id)
    .maybeSingle<PessoaAcesso>();

  if (!pessoa) return { erro: "Pessoa não encontrada." } as const;
  return { pessoa, quemPede: ctx.pessoa } as const;
}

/** Envia o convite por e-mail e liga o novo login à pessoa. */
export async function convidarPessoa(_prev: AcessoState, formData: FormData): Promise<AcessoState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!EMAIL.test(email)) return { status: "erro", mensagem: "Informe um e-mail válido." };

  const r = await carregar(String(formData.get("pessoa_id") ?? ""));
  if ("erro" in r) return { status: "erro", mensagem: r.erro };
  const { pessoa } = r;

  if (pessoa.usuario_id) return { status: "erro", mensagem: "Esta pessoa já tem acesso ao app." };
  if (!pessoa.ativo)
    return {
      status: "erro",
      mensagem: "Reative o cadastro antes de convidar.",
    };

  const convite = await enviarConvite(pessoa, email);
  if ("erro" in convite) return { status: "erro", mensagem: convite.erro };

  refresh();
  if (convite.jaTinhaLogin) {
    return { status: "sucesso", mensagem: `${email} já tem login no Baruk: o acesso foi liberado, sem convite.` };
  }
  if (convite.link) {
    return { status: "sucesso", mensagem: `Convite criado para ${email}.`, link: convite.link };
  }
  return { status: "sucesso", mensagem: `Convite enviado para ${email}.` };
}

/** Reenvia o convite de quem ainda não entrou (cria um link novo; o antigo deixa de valer). */
export async function reenviarConvitePessoa(_prev: AcessoState, formData: FormData): Promise<AcessoState> {
  const r = await carregar(String(formData.get("pessoa_id") ?? ""));
  if ("erro" in r) return { status: "erro", mensagem: r.erro };

  const convite = await reenviarConvite(r.pessoa);
  if ("erro" in convite) return { status: "erro", mensagem: convite.erro };

  refresh();
  if (convite.link) return { status: "sucesso", mensagem: "Convite refeito.", link: convite.link };
  return { status: "sucesso", mensagem: "Convite reenviado." };
}

/**
 * Remove o login da pessoa (cancela um convite pendente ou tira o acesso).
 * O cadastro e o histórico de relatórios continuam.
 */
export async function removerAcesso(_prev: AcessoState, formData: FormData): Promise<AcessoState> {
  const r = await carregar(String(formData.get("pessoa_id") ?? ""));
  if ("erro" in r) return { status: "erro", mensagem: r.erro };
  const { pessoa } = r;

  if (!pessoa.usuario_id) return { status: "erro", mensagem: "Esta pessoa não tem acesso ao app." };
  if (pessoa.id === r.quemPede.id) {
    return {
      status: "erro",
      mensagem: "Você não pode remover o seu próprio acesso.",
    };
  }
  if (pessoa.funcoes.length > 0) {
    return {
      status: "erro",
      mensagem: "O acesso de quem tem funções administrativas não pode ser removido.",
    };
  }

  const admin = createAdminClient();
  // O login do administrador da instalação nunca é apagado (a instalação
  // ficaria sem administrador): só é desligado da pessoa.
  const { data: administrador, error: erroAdmin } = await admin
    .from("administradores")
    .select("usuario_id")
    .eq("usuario_id", pessoa.usuario_id)
    .maybeSingle();
  if (erroAdmin) {
    console.error("Erro ao conferir administrador:", erroAdmin.code, erroAdmin.message);
    return { status: "erro", mensagem: "Não foi possível remover o acesso." };
  }
  // Apagar o login zera pessoas.usuario_id (on delete set null).
  const { error } = administrador
    ? await admin.from("pessoas").update({ usuario_id: null }).eq("id", pessoa.id)
    : await admin.auth.admin.deleteUser(pessoa.usuario_id);
  if (error) {
    console.error("Erro ao remover acesso:", error.code, error.message);
    return { status: "erro", mensagem: "Não foi possível remover o acesso." };
  }

  refresh();
  return { status: "sucesso", mensagem: "Acesso removido." };
}
