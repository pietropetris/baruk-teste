"use server";

import { AVISOS, horaValida, type EscolhasAvisos } from "@/lib/notificacoes/avisos";
import { getPessoa } from "@/lib/pessoa";

// Lembretes do relatório mensal: a pessoa escolhe quais avisos quer e a que
// horas. O RLS garante que cada um só mexe no que é seu.

export type Resultado = { ok: true } | { ok: false; mensagem: string };

const falha = (mensagem: string): Resultado => ({ ok: false, mensagem });

/** Grava quais avisos a pessoa quer e a que horas. */
export async function salvarEscolhas(escolhas: EscolhasAvisos): Promise<Resultado> {
  const linha: Record<string, boolean | number> = {};
  for (const a of AVISOS) {
    const e = escolhas?.[a.chave];
    if (!e || typeof e.ativo !== "boolean" || !horaValida(e.hora)) return falha("Escolha inválida.");
    linha[a.colunaAtivo] = e.ativo;
    linha[a.colunaHora] = e.hora;
  }
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");
  const { error } = await supabase.from("notificacoes_preferencias").upsert(
    {
      pessoa_id: pessoa.id,
      ...linha,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: "pessoa_id" },
  );
  if (error) {
    console.error("Erro ao salvar escolhas de notificações:", error);
    return falha("Não foi possível salvar as escolhas.");
  }
  return { ok: true };
}
