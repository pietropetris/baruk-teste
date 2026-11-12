import "server-only";
import { cache } from "react";
import { getPessoa } from "@/lib/pessoa";
import type { FuncaoServo } from "@/lib/types";
import { canaisNotificacao } from "./config";
import { LEMBRETES, papelLembrete } from "./funcoes";

/**
 * Funções de servo da pessoa logada (servos_designados). Memoizado por
 * requisição (menu, permissões e páginas).
 */
export const getServos = cache(async (): Promise<FuncaoServo[]> => {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return [];

  const { data, error } = await supabase
    .from("servos_designados")
    .select("funcao")
    .eq("pessoa_id", pessoa.id)
    .eq("congregacao_id", pessoa.congregacao_id);
  if (error) console.error("Erro ao carregar funções de servo:", error);
  return (data ?? []).map((s) => s.funcao as FuncaoServo);
});

/**
 * Área Lembretes (menu): existe para quem tem cadastro, enquanto a instalação
 * tiver algum canal de notificação configurado (senão fica escondida).
 * `funcoes` = a pessoa tem lembretes de função (aba Funções); `manutencao` = é o
 * Contato de Manutenção (aba Manutenção).
 */
export const getAreaLembretes = cache(async (): Promise<{ funcoes: boolean; manutencao: boolean } | null> => {
  const canais = canaisNotificacao();
  if (!canais.push && !canais.email) return null;
  const { pessoa } = await getPessoa();
  if (!pessoa) return null;
  const servos = await getServos();
  return {
    funcoes: LEMBRETES.some((l) => papelLembrete(l.tipo, pessoa.funcoes, servos)),
    manutencao: servos.includes("contato_manutencao"),
  };
});
