"use server";

import { redirect } from "next/navigation";
import { enviarRedefinicaoDeSenha } from "@/lib/acesso";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { erro?: string; email?: string };

export async function entrar(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const senha = String(formData.get("senha") ?? "");

  if (!email || !senha) {
    return { erro: "Informe e-mail e senha.", email };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: senha,
  });

  if (error) {
    // Credenciais erradas são esperadas; o resto vai para o log do servidor.
    if (error.code === "invalid_credentials") {
      return { erro: "E-mail ou senha incorretos.", email };
    }
    if (error.code === "email_not_confirmed") {
      return { erro: "Confirme seu e-mail antes de entrar.", email };
    }
    console.error("Erro no login:", error.status, error.code, error.message);
    return { erro: "Não foi possível entrar agora. Tente novamente.", email };
  }

  redirect("/");
}

export type EsqueciState = { enviado?: boolean; erro?: string; email?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "Esqueci minha senha": a resposta é a mesma exista ou não conta com o e-mail. */
export async function esqueciSenha(_prev: EsqueciState, formData: FormData): Promise<EsqueciState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL.test(email)) return { erro: "Informe um e-mail válido.", email };
  await enviarRedefinicaoDeSenha(email);
  return { enviado: true, email };
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
