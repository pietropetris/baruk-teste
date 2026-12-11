"use server";

import { refresh } from "next/cache";
import { mensagemDoBanco, secretarioDaAcao } from "@/lib/permissoes";

// Famílias e situação para partes (migração 027). Só o secretário; o banco
// confere (policies de familias e definir_situacao_partes).

export type Resultado = { ok: true } | { ok: false; mensagem: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SITUACOES = ["normal", "limitado", "nao_habilitado", "repreendido"] as const;
export type SituacaoPartes = (typeof SITUACOES)[number];

const falha = (mensagem: string): Resultado => ({ ok: false, mensagem });
const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : null);

function resultado(error: { code?: string; message: string } | null, padrao: string): Resultado {
  if (error) {
    console.error("Erro em famílias/situação:", error);
    return falha(mensagemDoBanco(error, padrao));
  }
  refresh();
  return { ok: true };
}

export async function definirSituacaoPartes(pessoaId: unknown, situacao: unknown): Promise<Resultado> {
  if (typeof pessoaId !== "string" || !UUID.test(pessoaId)) return falha("Pessoa inválida.");
  if (!SITUACOES.includes(situacao as SituacaoPartes)) return falha("Situação inválida.");
  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário define a situação para partes.");
  const { error } = await ctx.supabase.rpc("definir_situacao_partes", {
    alvo: pessoaId,
    nova_situacao: situacao,
  });
  return resultado(error, "Não foi possível salvar a situação.");
}

/** Dirigente de campo (migração 034): padrão todo irmão batizado, menos limitado; só o secretário muda. */
export async function definirDirigenteCampo(pessoaId: unknown, ligado: unknown): Promise<Resultado> {
  if (typeof pessoaId !== "string" || !UUID.test(pessoaId)) return falha("Pessoa inválida.");
  if (typeof ligado !== "boolean") return falha("Valor inválido.");
  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário define o dirigente de campo.");
  const { error } = await ctx.supabase.rpc("definir_dirigente_campo", {
    alvo: pessoaId,
    novo: ligado,
  });
  return resultado(error, "Não foi possível salvar.");
}

export async function criarFamilia(nome: unknown): Promise<Resultado> {
  const valor = texto(nome);
  if (!valor) return falha("Dê um nome à família.");
  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário cria famílias.");
  const { error } = await ctx.supabase
    .from("familias")
    .insert({ congregacao_id: ctx.pessoa.congregacao_id, nome: valor });
  return resultado(error, "Não foi possível criar a família.");
}

export async function renomearFamilia(id: unknown, nome: unknown): Promise<Resultado> {
  const valor = texto(nome);
  if (!Number.isInteger(id) || !valor) return falha("Dê um nome à família.");
  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário altera famílias.");
  const { error } = await ctx.supabase
    .from("familias")
    .update({ nome: valor })
    .eq("id", id as number)
    .eq("congregacao_id", ctx.pessoa.congregacao_id);
  return resultado(error, "Não foi possível renomear a família.");
}

export async function excluirFamilia(id: unknown): Promise<Resultado> {
  if (!Number.isInteger(id)) return falha("Família inválida.");
  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário exclui famílias.");
  const { error } = await ctx.supabase
    .from("familias")
    .delete()
    .eq("id", id as number)
    .eq("congregacao_id", ctx.pessoa.congregacao_id);
  return resultado(error, "Não foi possível excluir a família.");
}

/** Põe a pessoa na família (tirando-a da família em que estava). */
export async function moverParaFamilia(pessoaId: unknown, familiaId: unknown): Promise<Resultado> {
  if (typeof pessoaId !== "string" || !UUID.test(pessoaId) || !Number.isInteger(familiaId)) {
    return falha("Escolha a pessoa.");
  }
  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário altera famílias.");
  const { error } = await ctx.supabase
    .from("familias_membros")
    .upsert({ pessoa_id: pessoaId, familia_id: familiaId as number }, { onConflict: "pessoa_id" });
  return resultado(error, "Não foi possível incluir a pessoa.");
}

export async function tirarDaFamilia(pessoaId: unknown): Promise<Resultado> {
  if (typeof pessoaId !== "string" || !UUID.test(pessoaId)) return falha("Pessoa inválida.");
  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário altera famílias.");
  const { error } = await ctx.supabase.from("familias_membros").delete().eq("pessoa_id", pessoaId);
  return resultado(error, "Não foi possível tirar a pessoa da família.");
}
