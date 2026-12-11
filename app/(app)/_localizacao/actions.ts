"use server";

import { refresh } from "next/cache";
import { mensagemDoBanco } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

// Localização da congregação (migração 029): o banco confere quem define
// (coordenador da congregação ou administrador da instalação).

export type LocalizacaoState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
};

export async function definirLocalizacao(_prev: LocalizacaoState, formData: FormData): Promise<LocalizacaoState> {
  const congregacao = Number(formData.get("congregacao"));
  if (!Number.isInteger(congregacao) || congregacao <= 0) return { status: "erro", mensagem: "Congregação inválida." };

  const remover = formData.get("remover") === "1";
  const nome = String(formData.get("nome") ?? "").trim();
  const lat = Number(formData.get("lat"));
  const lon = Number(formData.get("lon"));
  let caixa: number[] | null = null;
  if (!remover) {
    if (!nome || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return { status: "erro", mensagem: "Escolha um lugar da lista." };
    }
    try {
      const c = JSON.parse(String(formData.get("caixa") || "null"));
      if (Array.isArray(c) && c.length === 4 && c.every((n) => Number.isFinite(n))) caixa = c;
    } catch {
      caixa = null;
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_localizacao_congregacao", {
    congregacao,
    nome_local: remover ? null : nome,
    latitude: remover ? null : lat,
    longitude: remover ? null : lon,
    caixa,
  });
  if (error) {
    console.error("Erro ao definir a localização:", error.code, error.message);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível salvar a localização."),
    };
  }
  refresh();
  return {
    status: "sucesso",
    mensagem: remover ? "Localização removida." : "Localização salva.",
  };
}
