"use server";

import { refresh } from "next/cache";
import { enviarConvite, ligarLogin, reenviarConvite } from "@/lib/acesso";
import { redefinirSegundoFator } from "@/lib/doisfatores";
import { ehAdminInstalacao, mensagemDoBanco } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Administrador da instalação: cria congregações e define o coordenador.
// As funções do banco (migração 020) conferem que quem chama é administrador.

export type InstalacaoState = {
  status: "idle" | "sucesso" | "erro" | "confirmar";
  mensagem?: string;
  /** Valores enviados, devolvidos em erro ou confirmação (o React limpa o formulário). */
  valores?: Record<string, string>;
  /** Link do convite para copiar (só quando o e-mail do Baruk não está configurado). */
  link?: string;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function criarCongregacao(_prev: InstalacaoState, formData: FormData): Promise<InstalacaoState> {
  const numeroTexto = String(formData.get("numero") ?? "").trim();
  const nome = String(formData.get("nome") ?? "").trim();
  const valores = { numero: numeroTexto, nome };
  const numero = Number(numeroTexto);
  if (!/^\d{1,9}$/.test(numeroTexto) || numero <= 0) {
    return {
      status: "erro",
      mensagem: "Informe o número oficial da congregação.",
      valores,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("criar_congregacao", {
    numero,
    nome_congregacao: nome,
  });
  if (error) {
    console.error("Erro ao criar congregação:", error);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível criar a congregação."),
      valores,
    };
  }

  refresh();
  return {
    status: "sucesso",
    mensagem: "Congregação criada. Agora defina o coordenador.",
  };
}

/**
 * Define o coordenador pelo nome (o banco usa o cadastro com esse nome ou
 * cria um de ancião) e, com e-mail, convida quem ainda não tem acesso.
 */
export async function definirCoordenador(_prev: InstalacaoState, formData: FormData): Promise<InstalacaoState> {
  const congregacao = Number(formData.get("congregacao") ?? "");
  const nome = String(formData.get("nome") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const acumular = formData.get("acumular") === "1";
  const valores = { nome, email };

  if (!Number.isInteger(congregacao) || congregacao <= 0) return { status: "erro", mensagem: "Congregação inválida." };
  if (email && !EMAIL.test(email)) return { status: "erro", mensagem: "Informe um e-mail válido.", valores };

  const supabase = await createClient();
  const { data: pessoaId, error } = await supabase.rpc("definir_coordenador", {
    congregacao,
    nome_pessoa: nome,
    acumular,
  });
  if (error || typeof pessoaId !== "string") {
    if (error?.code === "BK001") return { status: "confirmar", mensagem: error.message, valores };
    console.error("Erro ao definir coordenador:", error);
    return {
      status: "erro",
      mensagem: error
        ? mensagemDoBanco(error, "Não foi possível definir o coordenador.")
        : "Não foi possível definir o coordenador.",
      valores,
    };
  }

  // A função acima só funciona para o administrador: daqui em diante o
  // cliente admin pode ser usado para o convite.
  refresh();
  const { data: pessoa } = await createAdminClient()
    .from("pessoas")
    .select("id, nome, usuario_id")
    .eq("id", pessoaId)
    .maybeSingle<{ id: string; nome: string; usuario_id: string | null }>();

  if (pessoa?.usuario_id) {
    return {
      status: "sucesso",
      mensagem: `${nome} é o coordenador. Ele já tem acesso ao app.`,
    };
  }
  if (!email || !pessoa) {
    return {
      status: "sucesso",
      mensagem: `${nome} é o coordenador. Informe o e-mail dele para enviar o convite.`,
    };
  }
  const convite = await enviarConvite(pessoa, email);
  if ("erro" in convite) {
    return {
      status: "erro",
      mensagem: `${nome} é o coordenador, mas o convite falhou: ${convite.erro}`,
      valores,
    };
  }
  if (convite.jaTinhaLogin) {
    return {
      status: "sucesso",
      mensagem: `${nome} é o coordenador e usa o login de ${email}. Nenhum convite foi necessário.`,
    };
  }
  if (convite.link) {
    return {
      status: "sucesso",
      mensagem: `${nome} é o coordenador. Convite criado para ${email}.`,
      link: convite.link,
    };
  }
  return {
    status: "sucesso",
    mensagem: `${nome} é o coordenador. Convite enviado para ${email}.`,
  };
}

/** Reenvia o convite do coordenador, se ele ainda não entrou (cria um link novo; o antigo deixa de valer). */
export async function reenviarConviteCoordenador(_prev: InstalacaoState, formData: FormData): Promise<InstalacaoState> {
  const congregacao = Number(formData.get("congregacao") ?? "");
  if (!Number.isInteger(congregacao) || congregacao <= 0) return { status: "erro", mensagem: "Congregação inválida." };
  if (!(await ehAdminInstalacao())) return { status: "erro", mensagem: "Só o administrador da instalação pode fazer isso." };

  // Quem é o coordenador vem da função do administrador (não lê dados da congregação).
  const supabase = await createClient();
  const { data } = await supabase.rpc("congregacoes_da_instalacao");
  const linha = ((data ?? []) as { id: number; coordenador_id: string | null }[]).find((c) => c.id === congregacao);
  if (!linha?.coordenador_id) return { status: "erro", mensagem: "Esta congregação não tem coordenador." };

  const { data: pessoa } = await createAdminClient()
    .from("pessoas")
    .select("id, nome, usuario_id")
    .eq("id", linha.coordenador_id)
    .eq("congregacao_id", congregacao)
    .maybeSingle<{ id: string; nome: string; usuario_id: string | null }>();
  if (!pessoa) return { status: "erro", mensagem: "Coordenador não encontrado." };

  const convite = await reenviarConvite(pessoa);
  if ("erro" in convite) return { status: "erro", mensagem: convite.erro };
  refresh();
  if (convite.link) return { status: "sucesso", mensagem: "Convite refeito.", link: convite.link };
  return { status: "sucesso", mensagem: "Convite reenviado." };
}

/** Liga o login de quem está logado (o administrador) ao coordenador que ainda não tem acesso. */
export async function usarMeuLogin(_prev: InstalacaoState, formData: FormData): Promise<InstalacaoState> {
  const congregacao = Number(formData.get("congregacao") ?? "");
  if (!Number.isInteger(congregacao) || congregacao <= 0) return { status: "erro", mensagem: "Congregação inválida." };
  if (!(await ehAdminInstalacao())) return { status: "erro", mensagem: "Só o administrador da instalação pode fazer isso." };

  const supabase = await createClient();
  const { data: logado } = await supabase.auth.getUser();
  const { data } = await supabase.rpc("congregacoes_da_instalacao");
  const linha = ((data ?? []) as { id: number; coordenador_id: string | null }[]).find((c) => c.id === congregacao);
  if (!logado.user || !linha?.coordenador_id) return { status: "erro", mensagem: "Esta congregação não tem coordenador." };

  if (!(await ligarLogin(linha.coordenador_id, logado.user.id))) {
    return { status: "erro", mensagem: "Não foi possível ligar o seu login. Ele pode já estar ligado a outro cadastro." };
  }
  refresh();
  return { status: "sucesso", mensagem: "Pronto: o seu login agora é o do coordenador." };
}

/** Responde um pedido de exclusão de dados (concluído ou recusado). */
export async function responderExclusao(_prev: InstalacaoState, formData: FormData): Promise<InstalacaoState> {
  const solicitacao = Number(formData.get("solicitacao") ?? "");
  const situacao = String(formData.get("situacao") ?? "");
  const resposta = String(formData.get("resposta") ?? "").trim();
  const valores = { resposta };

  if (!Number.isInteger(solicitacao) || solicitacao <= 0) return { status: "erro", mensagem: "Pedido inválido." };
  if (situacao !== "concluida" && situacao !== "recusada")
    return { status: "erro", mensagem: "Escolha a resposta.", valores };
  if (situacao === "recusada" && !resposta) {
    return {
      status: "erro",
      mensagem: "Explique o motivo ao recusar.",
      valores,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("responder_solicitacao_exclusao", {
    solicitacao,
    nova_situacao: situacao,
    texto_resposta: resposta || null,
  });
  if (error) {
    console.error("Erro ao responder pedido de exclusão:", error);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível responder o pedido."),
      valores,
    };
  }

  refresh();
  return { status: "sucesso", mensagem: "Resposta registrada." };
}

// Segundo fator (migração 045): saída de emergência do administrador da instalação.

/** Desliga a exigência do 2FA de uma congregação (ex.: o coordenador perdeu o celular e os códigos). */
export async function desligarExigir2FA(congregacao: number): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  if (!Number.isInteger(congregacao) || congregacao <= 0) return { ok: false, mensagem: "Congregação inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("desligar_exigir_2fa", { congregacao });
  if (error) {
    console.error("Erro ao desligar a exigência do 2FA:", error);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível desligar a exigência."),
    };
  }
  refresh();
  return { ok: true };
}

/** Remove o app autenticador do coordenador de uma congregação; ele cadastra outro no próximo acesso. */
export async function redefinir2FACoordenador(
  congregacao: number,
): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  if (!Number.isInteger(congregacao) || congregacao <= 0) return { ok: false, mensagem: "Congregação inválida." };
  const supabase = await createClient();
  // Confere (no banco) que quem chama é o administrador da instalação.
  const { data: eAdmin, error: erroAdmin } = await supabase.rpc("congregacoes_2fa");
  if (erroAdmin || !eAdmin) return { ok: false, mensagem: "Apenas o administrador da instalação." };

  const admin = createAdminClient();
  const { data: coordenador } = await admin
    .from("pessoas")
    .select("usuario_id")
    .eq("congregacao_id", congregacao)
    .eq("ativo", true)
    .contains("funcoes", ["coordenador"])
    .maybeSingle<{ usuario_id: string | null }>();
  if (!coordenador?.usuario_id)
    return {
      ok: false,
      mensagem: "O coordenador ainda não tem acesso ao app.",
    };
  const ok = await redefinirSegundoFator(coordenador.usuario_id);
  if (!ok)
    return {
      ok: false,
      mensagem: "Não foi possível redefinir agora. Tente de novo.",
    };
  refresh();
  return { ok: true };
}
