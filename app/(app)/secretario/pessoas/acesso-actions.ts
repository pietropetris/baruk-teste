"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import { secretarioDaAcao } from "@/lib/permissoes";
import { createAdminClient } from "@/lib/supabase/admin";

export type AcessoState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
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
 * e que a pessoa é da congregação dele. Só depois o cliente admin é usado.
 */
async function carregar(pessoaId: string) {
  if (!UUID.test(pessoaId)) return { erro: "Pessoa inválida." } as const;

  const ctx = await secretarioDaAcao();
  if (!ctx) return { erro: "Apenas o secretário pode gerenciar acessos." } as const;

  const { data: pessoa } = await ctx.supabase
    .from("pessoas")
    .select("id, nome, ativo, usuario_id, funcoes")
    .eq("id", pessoaId)
    .eq("congregacao_id", ctx.pessoa.congregacao_id)
    .maybeSingle<PessoaAcesso>();

  if (!pessoa) return { erro: "Pessoa não encontrada." } as const;
  return { pessoa, secretario: ctx.pessoa } as const;
}

/** Endereço do app de onde o secretário está usando (vale para localhost, IP da rede e produção). */
async function origemDoApp() {
  const h = await headers();
  const origem = h.get("origin");
  if (origem) return origem;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const protocolo = h.get("x-forwarded-proto") ?? "http";
  return `${protocolo}://${host}`;
}

/** Envia o convite por e-mail e liga o novo login à pessoa. */
export async function convidarPessoa(_prev: AcessoState, formData: FormData): Promise<AcessoState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { status: "erro", mensagem: "Informe um e-mail válido." };

  const r = await carregar(String(formData.get("pessoa_id") ?? ""));
  if ("erro" in r) return { status: "erro", mensagem: r.erro };
  const { pessoa } = r;

  if (pessoa.usuario_id) return { status: "erro", mensagem: "Esta pessoa já tem acesso ao app." };
  if (!pessoa.ativo) return { status: "erro", mensagem: "Reative o cadastro antes de convidar." };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${await origemDoApp()}/auth/confirmar`,
    data: { nome: pessoa.nome },
  });

  if (error || !data.user) {
    console.error("Erro ao convidar:", error?.status, error?.code, error?.message);
    if (error?.code === "email_exists" || error?.status === 422) {
      return { status: "erro", mensagem: "Este e-mail já está em uso por outro login." };
    }
    if (error?.status === 429) {
      return {
        status: "erro",
        mensagem: "Limite de envio de e-mails atingido. Tente novamente mais tarde.",
      };
    }
    return { status: "erro", mensagem: "Não foi possível enviar o convite." };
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
    return { status: "erro", mensagem: "Não foi possível concluir o convite. Tente novamente." };
  }

  refresh();
  return { status: "sucesso", mensagem: `Convite enviado para ${email}.` };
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
  if (pessoa.id === r.secretario.id) {
    return { status: "erro", mensagem: "Você não pode remover o seu próprio acesso." };
  }
  if (pessoa.funcoes.length > 0) {
    return {
      status: "erro",
      mensagem: "O acesso de quem tem funções administrativas só pode ser removido pelo administrador.",
    };
  }

  // Apagar o login zera pessoas.usuario_id (on delete set null).
  const { error } = await createAdminClient().auth.admin.deleteUser(pessoa.usuario_id);
  if (error) {
    console.error("Erro ao remover acesso:", error.status, error.code, error.message);
    return { status: "erro", mensagem: "Não foi possível remover o acesso." };
  }

  refresh();
  return { status: "sucesso", mensagem: "Acesso removido." };
}
