"use server";

import { headers } from "next/headers";
import { mesAtual, mesValido, ultimoMesFechado } from "@/lib/mes";
import { canaisNotificacao } from "@/lib/notificacoes/config";
import { dispararLembreteAvulso } from "@/lib/notificacoes/avulso";
import { getPessoa } from "@/lib/pessoa";
import { ehSecretario } from "@/lib/permissoes";

// Lembrete avulso do secretário: avisa agora quem ainda não entregou o
// relatório do mês (o do último mês fechado ou o do mês em andamento).

export type EstadoAvulso = { status: "idle" } | { status: "ok" | "erro"; mensagem: string };

export async function lembrarPendentes(_anterior: EstadoAvulso, formData: FormData): Promise<EstadoAvulso> {
  const mes = String(formData.get("mes") ?? "");
  if (!mesValido(mes) || (mes !== ultimoMesFechado() && mes !== mesAtual())) {
    return {
      status: "erro",
      mensagem: "Só dá para lembrar do último mês fechado ou do mês em andamento.",
    };
  }
  const canais = canaisNotificacao();
  if (!canais.push && !canais.email) {
    return {
      status: "erro",
      mensagem: "As notificações não estão configuradas nesta instalação.",
    };
  }
  const { pessoa } = await getPessoa();
  if (!pessoa || !ehSecretario(pessoa)) return { status: "erro", mensagem: "Só o secretário envia este lembrete." };

  try {
    const origem = `https://${(await headers()).get("host") ?? "localhost"}`;
    const r = await dispararLembreteAvulso(pessoa.congregacao_id, mes, origem);
    if (r.pendentes === 0) return { status: "ok", mensagem: "Todos já enviaram o relatório." };
    const partes = [`${r.avisados} ${r.avisados === 1 ? "pessoa avisada" : "pessoas avisadas"}`];
    if (r.jaAvisados > 0) partes.push(`${r.jaAvisados} já tinham sido lembradas hoje ou estão em silêncio`);
    if (r.semCanal > 0) partes.push(`${r.semCanal} sem como receber avisos no app`);
    return {
      status: "ok",
      mensagem: `${partes.join("; ")}. Ainda faltam ${r.pendentes}.`,
    };
  } catch (e) {
    console.error("Erro no lembrete avulso:", e);
    return {
      status: "erro",
      mensagem: "Não foi possível enviar os lembretes agora.",
    };
  }
}
