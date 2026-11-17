"use server";

import { timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { instalacaoVazia } from "@/lib/instalacao";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type InstalarState = { erro?: string; email?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function segredoConfere(informado: string): boolean {
  const esperado = process.env.INSTALACAO_SEGREDO ?? "";
  if (!esperado) return false;
  const a = Buffer.from(informado);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Primeiro acesso de uma instalação nova: cria o login do administrador da
 * instalação. Exige o segredo definido em INSTALACAO_SEGREDO (quem fez o
 * deploy) e só funciona enquanto não existir nenhum administrador.
 */
export async function instalar(_prev: InstalarState, formData: FormData): Promise<InstalarState> {
  const segredo = String(formData.get("segredo") ?? "");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const senha = String(formData.get("senha") ?? "");
  const confirmacao = String(formData.get("confirmacao") ?? "");

  if (!(await instalacaoVazia())) return { erro: "Esta instalação já foi configurada.", email };
  if (!segredoConfere(segredo)) return { erro: "Senha de instalação incorreta.", email };
  if (!EMAIL.test(email)) return { erro: "Informe um e-mail válido.", email };
  if (senha.length < 10) return { erro: "Use uma senha com pelo menos 10 caracteres.", email };
  if (senha !== confirmacao) return { erro: "As senhas não são iguais.", email };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
  });
  if (error || !data.user) {
    console.error("Erro ao criar o administrador:", error?.status, error?.code, error?.message);
    return { erro: "Não foi possível criar o login. Confira o e-mail e tente de novo.", email };
  }

  const { error: erroAdmin } = await admin.from("administradores").insert({ usuario_id: data.user.id });
  if (erroAdmin) {
    // Não deixa um login órfão para trás.
    await admin.auth.admin.deleteUser(data.user.id);
    console.error("Erro ao registrar o administrador:", erroAdmin.message);
    return { erro: "Não foi possível concluir a instalação. Tente de novo.", email };
  }

  const supabase = await createClient();
  const { error: erroLogin } = await supabase.auth.signInWithPassword({ email, password: senha });
  redirect(erroLogin ? "/login" : "/instalacao");
}
