"use server";

import { refresh } from "next/cache";
import { removerEmailGuardado, guardarEmail } from "@/lib/integracoes/email-guardado";
import { criarCorreio } from "@/lib/notificacoes/envio";
import type { ConfigEmail } from "@/lib/notificacoes/config";
import { ehAdminInstalacao } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

// E-mail (SMTP) pelo painel de Integrações: o administrador da instalação informa
// os dados, o servidor manda um e-mail de teste para ele mesmo e só então guarda
// (cifrado, ver lib/integracoes/cofre.ts). Nada disso vai para o navegador depois.

export type EmailState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
  /** Valores enviados, devolvidos em erro (o React limpa o formulário). A senha nunca volta. */
  valores?: Record<string, string>;
};

async function administradorLogado(): Promise<{ id: string; email: string } | null> {
  if (!(await ehAdminInstalacao())) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return null;
  return { id: data.user.id, email: data.user.email };
}

function mensagemDeFalha(erro: unknown): string {
  const e = erro as { code?: string; responseCode?: number; message?: string };
  if (e.code === "EAUTH" || e.responseCode === 535) {
    return "O servidor recusou o usuário ou a senha. Confira os dados (no Gmail, use a senha de app, não a senha da conta).";
  }
  if (e.code === "ESOCKET" || e.code === "ECONNECTION" || e.code === "ETIMEDOUT" || e.code === "EDNS") {
    return "Não foi possível conectar ao servidor. Confira o endereço e a porta.";
  }
  return `O servidor recusou o envio: ${e.message ?? "erro desconhecido"}`;
}

/** Testa os dados enviando um e-mail ao administrador e, se chegou ao servidor, guarda. */
export async function salvarEmail(_prev: EmailState, formData: FormData): Promise<EmailState> {
  const admin = await administradorLogado();
  if (!admin) return { status: "erro", mensagem: "Só o administrador da instalação pode alterar o e-mail." };

  const servidor = String(formData.get("servidor") ?? "").trim();
  const porta = Number(String(formData.get("porta") ?? "").trim());
  const usuario = String(formData.get("usuario") ?? "").trim();
  const senha = String(formData.get("senha") ?? "");
  const remetente = String(formData.get("remetente") ?? "").trim();
  const valores = { servidor, porta: String(formData.get("porta") ?? ""), usuario, remetente };

  if (!servidor || !/^[\w.-]+$/.test(servidor)) return { status: "erro", mensagem: "Informe o endereço do servidor.", valores };
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) return { status: "erro", mensagem: "Informe a porta (por exemplo, 465 ou 587).", valores };
  if (!usuario) return { status: "erro", mensagem: "Informe o usuário.", valores };
  if (!senha) return { status: "erro", mensagem: "Informe a senha (ou a chave) do servidor de e-mail.", valores };
  if (!remetente || !/<?[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>?$/.test(remetente)) {
    return { status: "erro", mensagem: "Informe o remetente: um e-mail, ou Nome <e-mail>.", valores };
  }

  const config: ConfigEmail = { servidor, porta, usuario, senha, remetente };
  try {
    await criarCorreio(config).sendMail({
      from: remetente,
      to: admin.email,
      subject: "Teste de e-mail do Baruk",
      text: "Se você recebeu esta mensagem, o e-mail do Baruk está configurado. Convites, redefinição de senha e lembretes sairão por este servidor.",
    });
  } catch (erro) {
    console.error("Teste de SMTP falhou:", (erro as Error).message);
    return { status: "erro", mensagem: mensagemDeFalha(erro), valores };
  }

  const falha = await guardarEmail(config, admin.id);
  if (falha) return { status: "erro", mensagem: falha, valores };

  refresh();
  return {
    status: "sucesso",
    mensagem: `Configurado. Enviamos um e-mail de teste para ${admin.email}; confira a caixa de entrada e o spam.`,
  };
}

export async function removerEmail(): Promise<EmailState> {
  if (!(await administradorLogado())) return { status: "erro", mensagem: "Só o administrador da instalação pode alterar o e-mail." };
  const falha = await removerEmailGuardado();
  if (falha) return { status: "erro", mensagem: falha };
  refresh();
  return { status: "sucesso", mensagem: "Configuração removida. Valem as variáveis SMTP_* do ambiente, se existirem." };
}
