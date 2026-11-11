"use server";

import { refresh } from "next/cache";
import { tipoEventoValido } from "@/lib/eventos";
import { dataValida } from "@/lib/mes";
import { getPessoa } from "@/lib/pessoa";
import { ehSecretario, mensagemDoBanco } from "@/lib/permissoes";

// Eventos da congregação (migração 036): só o secretário cadastra, edita e
// exclui. O banco confere de novo (policies com secretario_da).

export type Valores = { id: string; tipo: string; titulo: string; data: string; hora: string; observacao: string };

export type EventoState =
  | { status: "idle" }
  | { status: "sucesso"; mensagem: string }
  | { status: "erro"; mensagem: string; valores: Valores };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();

export async function salvarEvento(_anterior: EventoState, formData: FormData): Promise<EventoState> {
  const valores: Valores = {
    id: texto(formData, "id"),
    tipo: texto(formData, "tipo"),
    titulo: texto(formData, "titulo"),
    data: texto(formData, "data"),
    hora: texto(formData, "hora"),
    observacao: texto(formData, "observacao"),
  };
  const erro = (mensagem: string): EventoState => ({ status: "erro", mensagem, valores });

  if (!tipoEventoValido(valores.tipo)) return erro("Escolha o tipo do evento.");
  if (valores.tipo === "outro" && !valores.titulo) return erro("Dê um nome ao evento (tipo “Outro”).");
  if (valores.titulo.length > 120) return erro("O título tem no máximo 120 caracteres.");
  if (valores.observacao.length > 300) return erro("A observação tem no máximo 300 caracteres.");
  if (!dataValida(valores.data)) return erro("Informe a data do evento.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(valores.hora)) return erro("Informe a hora do evento.");

  const { supabase, pessoa } = await getPessoa();
  if (!pessoa || !ehSecretario(pessoa)) return erro("Só o secretário cadastra eventos.");

  const linha = {
    tipo: valores.tipo,
    titulo: valores.titulo || null,
    data: valores.data,
    hora: valores.hora,
    observacao: valores.observacao || null,
  };
  const { error } = valores.id
    ? await supabase.from("eventos_congregacao").update(linha).eq("id", Number(valores.id))
    : await supabase
        .from("eventos_congregacao")
        .insert({ ...linha, congregacao_id: pessoa.congregacao_id, criado_por: pessoa.id });
  if (error) {
    console.error("Erro ao salvar evento:", error);
    return erro(mensagemDoBanco(error, "Não foi possível salvar o evento."));
  }
  refresh();
  return { status: "sucesso", mensagem: valores.id ? "Evento atualizado." : "Evento adicionado." };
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
