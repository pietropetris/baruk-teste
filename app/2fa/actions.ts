"use server";

import { redirect } from "next/navigation";
import { gerarCodigosDeRecuperacao, gerarCodigosSeNaoHouver, usarCodigoDeRecuperacao } from "@/lib/doisfatores";
import { createClient } from "@/lib/supabase/server";

// Segundo fator (migração 045): cadastro do app autenticador (TOTP, do Supabase
// Auth), confirmação do código ao entrar e códigos de recuperação.

export type EstadoCodigo = { erro?: string };

async function usuarioLogado() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub ?? null;
  return { supabase, userId };
}

export type DadosCadastro = {
  fatorId: string;
  qr: string;
  segredo: string;
  uri: string;
};

/** Começa o cadastro: cria o fator (ainda não confirmado) e devolve o QR code e a chave. */
export async function iniciarCadastro(): Promise<{ erro: string } | DadosCadastro> {
  const { supabase, userId } = await usuarioLogado();
  if (!userId) return { erro: "Sua sessão expirou. Entre de novo." };

  const { data: lista, error: erroLista } = await supabase.auth.mfa.listFactors();
  if (erroLista) {
    console.error("Erro ao listar fatores:", erroLista.message);
    return { erro: "Não foi possível iniciar o cadastro. Tente novamente." };
  }
  if ((lista?.totp ?? []).length > 0) return { erro: "Você já tem um app autenticador cadastrado." };
  // Um cadastro abandonado deixa um fator sem confirmar, que impediria o próximo.
  for (const f of lista?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Baruk",
    issuer: "Baruk",
  });
  if (error || !data) {
    console.error("Erro ao cadastrar o 2FA:", error?.status, error?.code, error?.message);
    return {
      erro: "Não foi possível iniciar o cadastro. O 2FA pode não estar ativado neste servidor.",
    };
  }
  return {
    fatorId: data.id,
    qr: data.totp.qr_code,
    segredo: data.totp.secret,
    uri: data.totp.uri,
  };
}

/** Confirma o código do app, conclui o cadastro e devolve os códigos de recuperação (uma única vez). */
export async function confirmarCadastro(
  fatorId: string,
  codigo: string,
): Promise<{ erro: string } | { codigos: string[] }> {
  const { supabase, userId } = await usuarioLogado();
  if (!userId) return { erro: "Sua sessão expirou. Entre de novo." };
  if (!/^\d{6}$/.test(codigo)) return { erro: "O código tem 6 números." };

  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: fatorId,
    code: codigo,
  });
  if (error) {
    if (error.code === "mfa_verification_failed") return { erro: "Código incorreto. Confira o app e tente de novo." };
    console.error("Erro ao confirmar o 2FA:", error.status, error.code, error.message);
    return { erro: "Não foi possível confirmar agora. Tente de novo." };
  }
  const codigos = await gerarCodigosSeNaoHouver(userId);
  // Já tinha códigos de um fator anterior: nada novo a mostrar.
  return { codigos: codigos ?? [] };
}

/** Pede o código do app ao entrar. */
export async function verificarCodigo(_anterior: EstadoCodigo, formData: FormData): Promise<EstadoCodigo> {
  const codigo = String(formData.get("codigo") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(codigo)) return { erro: "O código tem 6 números." };

  const { supabase, userId } = await usuarioLogado();
  if (!userId) redirect("/login");
  const { data: lista } = await supabase.auth.mfa.listFactors();
  const fator = lista?.totp?.[0];
  if (!fator) redirect("/2fa");

  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: fator.id,
    code: codigo,
  });
  if (error) {
    if (error.code === "mfa_verification_failed") return { erro: "Código incorreto. Confira o app e tente de novo." };
    console.error("Erro ao verificar o 2FA:", error.status, error.code, error.message);
    return { erro: "Não foi possível verificar agora. Tente de novo." };
  }
  redirect("/");
}

/** Perdeu o celular: um código de recuperação remove o app antigo e leva ao cadastro de outro. */
export async function usarRecuperacao(_anterior: EstadoCodigo, formData: FormData): Promise<EstadoCodigo> {
  const { userId } = await usuarioLogado();
  if (!userId) redirect("/login");
  const ok = await usarCodigoDeRecuperacao(userId, String(formData.get("codigo") ?? ""));
  if (!ok) return { erro: "Código de recuperação inválido ou já usado." };
  redirect("/2fa");
}

/** Novos códigos de recuperação (só com a sessão já confirmada pelo app). */
export async function gerarNovosCodigos(): Promise<{ erro: string } | { codigos: string[] }> {
  const { supabase, userId } = await usuarioLogado();
  if (!userId) return { erro: "Sua sessão expirou. Entre de novo." };
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data?.currentLevel !== "aal2") return { erro: "Confirme o código do app antes de gerar novos códigos." };
  const codigos = await gerarCodigosDeRecuperacao(userId);
  return codigos ? { codigos } : { erro: "Não foi possível gerar os códigos." };
}

/** Depois de cadastrar uma passkey: gera os códigos de recuperação se ainda não houver (null = já tinha). */
export async function codigosAposPasskey(): Promise<{ erro: string } | { codigos: string[] }> {
  const { supabase, userId } = await usuarioLogado();
  if (!userId) return { erro: "Sua sessão expirou. Entre de novo." };
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data?.currentLevel !== "aal2") return { erro: "A passkey ainda não foi confirmada nesta sessão." };
  const codigos = await gerarCodigosSeNaoHouver(userId);
  return { codigos: codigos ?? [] };
}
