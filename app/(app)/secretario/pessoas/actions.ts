"use server";

import { redirect } from "next/navigation";
import { mensagemDoBanco, secretarioDaAcao } from "@/lib/permissoes";
import type { Designacao } from "@/lib/types";

export type ValoresPessoa = {
  nome: string;
  designacao: Designacao;
  grupo_id: number | null;
  pioneiro_regular: boolean;
  ativo: boolean;
};

export type PessoaState = {
  erro?: string;
  /** Valores enviados, para o formulário não perder o que foi digitado em caso de erro. */
  valores?: ValoresPessoa;
};

const DESIGNACOES: Designacao[] = ["publicador", "servo_ministerial", "anciao"];

/**
 * Cria (sem id) ou atualiza (com id) uma pessoa da congregação do secretário.
 * Funções administrativas (ex.: secretário) não passam por aqui: só o
 * administrador as define (o banco recusa alterações vindas do app).
 */
export async function salvarPessoa(
  _prev: PessoaState,
  formData: FormData,
): Promise<PessoaState> {
  const id = String(formData.get("id") ?? "") || null;
  const nome = String(formData.get("nome") ?? "").trim().replace(/\s+/g, " ");
  const designacao = String(formData.get("designacao") ?? "") as Designacao;
  const grupoTexto = String(formData.get("grupo_id") ?? "");
  const grupoId = grupoTexto === "" ? null : Number(grupoTexto);
  const pioneiroRegular = formData.get("pioneiro_regular") === "on";
  const ativo = formData.get("ativo") === "on";

  const valores: ValoresPessoa = {
    nome,
    designacao,
    grupo_id: grupoId,
    pioneiro_regular: pioneiroRegular,
    ativo,
  };
  const falha = (erro: string): PessoaState => ({ erro, valores });

  if (nome.length < 2) return falha("Informe o nome completo.");
  if (nome.length > 120) return falha("O nome é longo demais.");
  if (!DESIGNACOES.includes(designacao)) return falha("Escolha a designação.");
  if (grupoId !== null && !Number.isInteger(grupoId)) return falha("Grupo inválido.");

  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário pode alterar cadastros.");
  const { supabase, pessoa: secretario } = ctx;

  const dados = {
    nome,
    designacao,
    grupo_id: grupoId,
    pioneiro_regular: pioneiroRegular,
  };

  const { error } = id
    ? await supabase
        .from("pessoas")
        .update({ ...dados, ativo })
        .eq("id", id)
        .eq("congregacao_id", secretario.congregacao_id)
    : await supabase
        .from("pessoas")
        .insert({ ...dados, congregacao_id: secretario.congregacao_id });

  if (error) {
    console.error("Erro ao salvar pessoa:", error);
    if (
      error.message.includes("pessoas_funcoes_anciao_check") ||
      error.message.includes("pessoas_secretario_anciao_check")
    ) {
      return falha("Esta pessoa tem uma função administrativa e precisa ser ancião.");
    }
    return falha(mensagemDoBanco(error, "Não foi possível salvar. Tente novamente."));
  }

  redirect("/secretario/pessoas");
}
