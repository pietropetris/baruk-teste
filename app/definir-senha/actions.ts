"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type SenhaState = { erro?: string };

/** Define a senha de quem entrou pelo link do convite (ou de redefinição). */
export async function definirSenha(_prev: SenhaState, formData: FormData): Promise<SenhaState> {
  const senha = String(formData.get("senha") ?? "");
  const confirmacao = String(formData.get("confirmacao") ?? "");

  if (senha.length < 8) return { erro: "A senha precisa ter pelo menos 8 caracteres." };
  if (senha.length > 72) return { erro: "A senha pode ter no máximo 72 caracteres." };
  if (senha !== confirmacao) return { erro: "As senhas não conferem." };

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims.sub) {
    return { erro: "O link expirou. Peça ao secretário um novo convite." };
  }

  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) {
    console.error("Erro ao definir senha:", error.status, error.code, error.message);
    if (error.code === "weak_password") {
      return { erro: "Senha fraca. Use letras e números, com pelo menos 8 caracteres." };
    }
    if (error.code === "same_password") {
      return { erro: "Escolha uma senha diferente da anterior." };
    }
    return { erro: "Não foi possível definir a senha. Tente novamente." };
  }

  redirect("/");
}
