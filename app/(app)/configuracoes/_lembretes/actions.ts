"use server";

import { refresh } from "next/cache";
import { lerConfig, papelLembrete, servoComArea, tipoLembreteValido } from "@/lib/notificacoes/funcoes";
import { getPessoa } from "@/lib/pessoa";
import { mensagemDoBanco } from "@/lib/permissoes";
import type { FuncaoServo } from "@/lib/types";

// Lembretes das funções (migrações 022 e 023): escolhas da própria pessoa e as
// respostas "Já fiz" / "Me lembre de novo". O banco confere a função de novo
// (validar_lembrete_funcao, responder_lembrete).

export type Resultado = { ok: true } | { ok: false; mensagem: string };

const falha = (mensagem: string): Resultado => ({ ok: false, mensagem });

export async function salvarLembreteFuncao(tipo: unknown, dados: unknown): Promise<Resultado> {
  if (!tipoLembreteValido(tipo)) return falha("Lembrete inválido.");
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");

  const { data: servos } = await supabase
    .from("servos_designados")
    .select("funcao")
    .eq("pessoa_id", pessoa.id)
    .eq("congregacao_id", pessoa.congregacao_id);
  const papel = papelLembrete(tipo, pessoa.funcoes, (servos ?? []).map((s) => s.funcao as FuncaoServo));
  if (!papel) return falha("Este lembrete não faz parte da sua função.");
  const config = lerConfig(tipo, dados, papel);
  if (!config) return falha("Escolha inválida.");

  const { error } = await supabase
    .from("lembretes_funcao")
    .upsert({ pessoa_id: pessoa.id, tipo, ...config }, { onConflict: "pessoa_id,tipo" });
  if (error) {
    console.error("Erro ao salvar lembrete:", error);
    return falha(mensagemDoBanco(error, "Não foi possível salvar o lembrete."));
  }
  return { ok: true };
}

/** Lembretes de um servo em Configurações ou numa área própria (migração 024). */
export async function alternarAreaPropria(servo: unknown, ativa: unknown): Promise<Resultado> {
  if (!servoComArea(servo) || typeof ativa !== "boolean") return falha("Escolha inválida.");
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");

  const [servosRes, preferenciaRes] = await Promise.all([
    supabase
      .from("servos_designados")
      .select("funcao")
      .eq("pessoa_id", pessoa.id)
      .eq("congregacao_id", pessoa.congregacao_id)
      .eq("funcao", servo),
    supabase
      .from("notificacoes_preferencias")
      .select("lembretes_area_propria")
      .eq("pessoa_id", pessoa.id)
      .maybeSingle<{ lembretes_area_propria: string[] }>(),
  ]);
  if (ativa && (servosRes.data ?? []).length === 0) return falha("Esta função não é sua.");

  const atuais = (preferenciaRes.data?.lembretes_area_propria ?? []).filter(servoComArea);
  const novas = ativa ? [...new Set([...atuais, servo])] : atuais.filter((s) => s !== servo);
  const { error } = await supabase
    .from("notificacoes_preferencias")
    .upsert(
      { pessoa_id: pessoa.id, lembretes_area_propria: novas, atualizado_em: new Date().toISOString() },
      { onConflict: "pessoa_id" },
    );
  if (error) {
    console.error("Erro ao salvar a área dos lembretes:", error);
    return falha("Não foi possível salvar a escolha.");
  }
  // O menu e as abas mudam junto.
  refresh();
  return { ok: true };
}

export async function responderLembrete(tipo: unknown, referencia: unknown, resposta: unknown): Promise<Resultado> {
  if (!tipoLembreteValido(tipo) || typeof referencia !== "string" || (resposta !== "feito" && resposta !== "adiar")) {
    return falha("Resposta inválida.");
  }
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");
  const { error } = await supabase.rpc("responder_lembrete", { tipo_lembrete: tipo, ciclo: referencia, resposta });
  if (error) {
    console.error("Erro ao responder lembrete:", error);
    return falha(mensagemDoBanco(error, "Não foi possível registrar a resposta."));
  }
  refresh();
  return { ok: true };
}
