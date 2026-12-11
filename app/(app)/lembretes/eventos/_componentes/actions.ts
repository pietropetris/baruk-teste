"use server";

import { refresh } from "next/cache";
import { tipoEventoValido } from "@/lib/eventos";
import { dataValida } from "@/lib/mes";
import { getPessoa } from "@/lib/pessoa";
import { ehSecretario, mensagemDoBanco } from "@/lib/permissoes";

// Eventos da congregação (migração 036): só o secretário cadastra, edita e
// exclui. O banco confere de novo (policies com secretario_da).

export type Valores = {
  id: string;
  tipo: string;
  titulo: string;
  data: string;
  hora: string;
  dataFim: string;
  horaFim: string;
  observacao: string;
};

export type EventoState =
  { status: "idle" } | { status: "sucesso"; mensagem: string } | { status: "erro"; mensagem: string; valores: Valores };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();

export async function salvarEvento(_anterior: EventoState, formData: FormData): Promise<EventoState> {
  const valores: Valores = {
    id: texto(formData, "id"),
    tipo: texto(formData, "tipo"),
    titulo: texto(formData, "titulo"),
    data: texto(formData, "data"),
    hora: texto(formData, "hora"),
    dataFim: texto(formData, "data_fim"),
    horaFim: texto(formData, "hora_fim"),
    observacao: texto(formData, "observacao"),
  };
  const erro = (mensagem: string): EventoState => ({
    status: "erro",
    mensagem,
    valores,
  });

  if (!tipoEventoValido(valores.tipo)) return erro("Escolha o tipo do evento.");
  if (valores.tipo === "outro" && !valores.titulo) return erro("Dê um nome ao evento (tipo “Outro”).");
  if (valores.titulo.length > 120) return erro("O título tem no máximo 120 caracteres.");
  if (valores.observacao.length > 300) return erro("A observação tem no máximo 300 caracteres.");
  if (!dataValida(valores.data)) return erro("Informe a data do evento.");
  const horaOk = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
  if (valores.hora && !horaOk(valores.hora)) return erro("A hora de início está inválida.");
  if (valores.horaFim && !horaOk(valores.horaFim)) return erro("A hora de término está inválida.");
  if (valores.dataFim && !dataValida(valores.dataFim)) return erro("A data de término está inválida.");
  if (valores.dataFim && valores.dataFim < valores.data) return erro("O término não pode ser antes do início.");
  const mesmoDia = !valores.dataFim || valores.dataFim === valores.data;
  if (mesmoDia && valores.hora && valores.horaFim && valores.horaFim <= valores.hora) {
    return erro("A hora de término precisa ser depois da hora de início.");
  }

  const { supabase, pessoa } = await getPessoa();
  if (!pessoa || !ehSecretario(pessoa)) return erro("Só o secretário cadastra eventos.");

  const linha = {
    tipo: valores.tipo,
    titulo: valores.titulo || null,
    data: valores.data,
    hora: valores.hora || null,
    data_fim: valores.dataFim && valores.dataFim !== valores.data ? valores.dataFim : null,
    hora_fim: valores.horaFim || null,
    observacao: valores.observacao || null,
  };
  const { error } = valores.id
    ? await supabase.from("eventos_congregacao").update(linha).eq("id", Number(valores.id))
    : await supabase.from("eventos_congregacao").insert({
        ...linha,
        congregacao_id: pessoa.congregacao_id,
        criado_por: pessoa.id,
      });
  if (error) {
    console.error("Erro ao salvar evento:", error);
    return erro(mensagemDoBanco(error, "Não foi possível salvar o evento."));
  }
  refresh();
  return {
    status: "sucesso",
    mensagem: valores.id ? "Evento atualizado." : "Evento adicionado.",
  };
}

export async function excluirEvento(id: number): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  if (!Number.isInteger(id)) return { ok: false, mensagem: "Evento inválido." };
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa || !ehSecretario(pessoa)) return { ok: false, mensagem: "Só o secretário exclui eventos." };
  const { error } = await supabase.from("eventos_congregacao").delete().eq("id", id);
  if (error) {
    console.error("Erro ao excluir evento:", error);
    return { ok: false, mensagem: "Não foi possível excluir o evento." };
  }
  refresh();
  return { ok: true };
}
