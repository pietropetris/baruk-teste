"use server";

import { somarDias } from "@/lib/designacoes/semana";
import { dataAtual } from "@/lib/mes";
import { getPessoa } from "@/lib/pessoa";

// Escolhas da própria pessoa na área Lembretes (eventos, designações e
// silêncio; migração 036). Cada uma grava na hora; o RLS e as constraints
// da tabela conferem de novo.

export type Resultado = { ok: true } | { ok: false; mensagem: string };

const falha = (mensagem: string): Resultado => ({ ok: false, mensagem });
const hora = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

async function gravar(campos: Record<string, boolean | number | string | null>): Promise<Resultado> {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");
  const { error } = await supabase
    .from("notificacoes_preferencias")
    .upsert({ pessoa_id: pessoa.id, ...campos, atualizado_em: new Date().toISOString() }, { onConflict: "pessoa_id" });
  if (error) {
    console.error("Erro ao salvar preferências de lembretes:", error);
    return falha("Não foi possível salvar a escolha.");
  }
  return { ok: true };
}

export async function salvarAvisoEventos(ativo: unknown, diasAntes: unknown, horario: unknown): Promise<Resultado> {
  if (typeof ativo !== "boolean" || ![0, 1, 2, 7].includes(diasAntes as number) || !hora(horario, 7, 22)) {
    return falha("Escolha inválida.");
  }
  return gravar({ eventos_ativo: ativo, eventos_dias_antes: diasAntes as number, hora_eventos: horario });
}

export async function salvarAvisoDesignacoes(ativo: unknown, dia: unknown, horario: unknown): Promise<Resultado> {
  if (typeof ativo !== "boolean" || (dia !== 0 && dia !== 1) || !hora(horario, 7, 22)) return falha("Escolha inválida.");
  return gravar({ designacoes_ativo: ativo, designacoes_dia: dia, hora_designacoes: horario });
}

export async function salvarAvisoVespera(ativo: unknown, horario: unknown): Promise<Resultado> {
  if (typeof ativo !== "boolean" || !hora(horario, 7, 22)) return falha("Escolha inválida.");
  return gravar({ vespera_ativo: ativo, hora_vespera: horario });
}

export async function salvarAvisoEditor(ativo: unknown, horario: unknown): Promise<Resultado> {
  if (typeof ativo !== "boolean" || !hora(horario, 7, 22)) return falha("Escolha inválida.");
  return gravar({ editor_ativo: ativo, hora_editor: horario });
}

export async function salvarSilencio(ativo: unknown, inicio: unknown, fim: unknown): Promise<Resultado> {
  if (typeof ativo !== "boolean" || !hora(inicio, 0, 23) || !hora(fim, 0, 23)) return falha("Escolha inválida.");
  return gravar({ silencio_ativo: ativo, silencio_inicio: inicio, silencio_fim: fim });
}

/** Pausa todos os avisos por alguns dias (hoje inclusive) ou, com null, retoma. */
export async function pausarAvisos(dias: unknown): Promise<Resultado> {
  if (dias !== null && !hora(dias, 1, 90)) return falha("Escolha inválida.");
  return gravar({ pausa_ate: dias === null ? null : somarDias(dataAtual(), dias - 1) });
}
