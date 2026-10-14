"use server";

import { redirect } from "next/navigation";
import { inteiro } from "@/lib/formulario";
import { mesAtual, mesValido, paraData } from "@/lib/mes";
import { mensagemDoBanco, secretarioDaAcao } from "@/lib/permissoes";
import { ehPioneiro, type TipoServico } from "@/lib/types";

export type LancamentoState = {
  erro?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS: TipoServico[] = ["publicador", "pioneiro_auxiliar", "pioneiro_regular"];

function lerAlvo(formData: FormData) {
  const pessoaId = String(formData.get("pessoa_id") ?? "");
  const mes = String(formData.get("mes") ?? "");
  if (!UUID.test(pessoaId) || !mesValido(mes) || mes > mesAtual()) return null;
  return { pessoaId, mes };
}

/**
 * Secretário lança ou corrige o relatório de qualquer pessoa da congregação,
 * em qualquer mês até o atual (o publicador só pode o atual e o anterior).
 */
export async function salvarLancamento(
  _prev: LancamentoState,
  formData: FormData,
): Promise<LancamentoState> {
  const alvo = lerAlvo(formData);
  if (!alvo) return { erro: "Publicador ou mês inválido." };

  const tipo = String(formData.get("tipo_servico") ?? "") as TipoServico;
  if (!TIPOS.includes(tipo)) return { erro: "Escolha o tipo de serviço." };

  const estudos = inteiro(formData.get("estudos"), 999);
  if (estudos === null) return { erro: "Estudos bíblicos devem ser um número inteiro." };

  let horas = 0;
  let participou: boolean;
  if (ehPioneiro(tipo)) {
    const valor = inteiro(formData.get("horas"), 744);
    if (valor === null) return { erro: "Horas devem ser um número inteiro entre 0 e 744." };
    horas = valor;
    participou = horas > 0;
  } else {
    participou = formData.get("participou") === "on";
  }

  const observacoes = String(formData.get("observacoes") ?? "").trim() || null;

  const ctx = await secretarioDaAcao();
  if (!ctx) return { erro: "Apenas o secretário pode lançar relatórios." };

  // congregacao_id é preenchido pelo banco a partir da pessoa; o RLS confere
  // que ela é da congregação do secretário.
  const { error } = await ctx.supabase.from("relatorios").upsert(
    {
      publicador_id: alvo.pessoaId,
      mes: paraData(alvo.mes),
      tipo_servico: tipo,
      horas,
      estudos,
      participou_ministerio: participou,
      observacoes,
      enviado_em: new Date().toISOString(),
    },
    { onConflict: "publicador_id,mes" },
  );

  if (error) {
    console.error("Erro ao lançar relatório:", error);
    return { erro: mensagemDoBanco(error, "Não foi possível salvar o relatório.") };
  }

  redirect(`/secretario?mes=${alvo.mes}`);
}

export async function excluirLancamento(
  _prev: LancamentoState,
  formData: FormData,
): Promise<LancamentoState> {
  const alvo = lerAlvo(formData);
  if (!alvo) return { erro: "Publicador ou mês inválido." };

  const ctx = await secretarioDaAcao();
  if (!ctx) return { erro: "Apenas o secretário pode excluir relatórios." };

  const { error } = await ctx.supabase
    .from("relatorios")
    .delete()
    .eq("publicador_id", alvo.pessoaId)
    .eq("mes", paraData(alvo.mes))
    .eq("congregacao_id", ctx.pessoa.congregacao_id);

  if (error) {
    console.error("Erro ao excluir relatório:", error);
    return { erro: mensagemDoBanco(error, "Não foi possível excluir o relatório.") };
  }

  redirect(`/secretario?mes=${alvo.mes}`);
}
