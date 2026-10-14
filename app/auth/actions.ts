"use server";

import { redirect } from "next/navigation";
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
    // DEBUG: log detalhado do erro do Supabase Auth (remover em produção).
    console.log("[login] signInWithPassword falhou:", {
      email,
      name: error.name,
      status: error.status,
      code: error.code,
      message: error.message,
      supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
      error,
    });

    // DEBUG: exibe a mensagem exata do Supabase na tela.
    return {
      erro: `${error.message} (status: ${error.status ?? "?"}, code: ${error.code ?? "?"})`,
      email,
    };
  }

  redirect("/");
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
