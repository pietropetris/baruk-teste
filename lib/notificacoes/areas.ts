import "server-only";
import { cache } from "react";
import { getPessoa } from "@/lib/pessoa";
import type { FuncaoServo } from "@/lib/types";
import { canaisNotificacao } from "./config";
import { AREAS_SERVO, type ServoComArea } from "./funcoes";

/**
 * Funções de servo da pessoa logada e as áreas próprias de lembretes que ela
 * ativou (migração 024). Uma área só existe com algum canal de notificação
 * configurado e enquanto a pessoa tiver a função. Memoizado por requisição
 * (menu, abas e páginas).
 */
export const getServosEAreas = cache(async (): Promise<{ servos: FuncaoServo[]; areas: ServoComArea[] }> => {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return { servos: [], areas: [] };

  const [servosRes, preferenciaRes] = await Promise.all([
    supabase
      .from("servos_designados")
      .select("funcao")
      .eq("pessoa_id", pessoa.id)
      .eq("congregacao_id", pessoa.congregacao_id),
    supabase
      .from("notificacoes_preferencias")
      .select("lembretes_area_propria")
      .eq("pessoa_id", pessoa.id)
      .maybeSingle<{ lembretes_area_propria: string[] }>(),
  ]);
  if (servosRes.error) console.error("Erro ao carregar funções de servo:", servosRes.error);
  if (preferenciaRes.error) console.error("Erro ao carregar áreas dos lembretes:", preferenciaRes.error);

  const servos = (servosRes.data ?? []).map((s) => s.funcao as FuncaoServo);
  const canais = canaisNotificacao();
  if (!canais.push && !canais.email) return { servos, areas: [] };
  const escolhidas = preferenciaRes.data?.lembretes_area_propria ?? [];
  const areas = AREAS_SERVO.map((a) => a.servo).filter((s) => servos.includes(s) && escolhidas.includes(s));
  return { servos, areas };
});
