"use server";

import { refresh } from "next/cache";
import { mensagemDoBanco, secretarioDaAcao } from "@/lib/permissoes";

export type GrupoState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function lerNome(formData: FormData): string | null {
  const nome = String(formData.get("nome") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  return nome.length >= 1 && nome.length <= 60 ? nome : null;
}

/** Cria (sem id) ou atualiza (com id) um grupo: nome e superintendente. */
export async function salvarGrupo(_prev: GrupoState, formData: FormData): Promise<GrupoState> {
  const id = Number(formData.get("id") ?? "") || null;
  const nome = lerNome(formData);
  const superTexto = String(formData.get("superintendente_id") ?? "");
  const superintendenteId = superTexto === "" ? null : superTexto;

  if (!nome)
    return {
      status: "erro",
      mensagem: "Informe um nome de até 60 caracteres.",
    };
  if (superintendenteId && !UUID.test(superintendenteId)) {
    return { status: "erro", mensagem: "Superintendente inválido." };
  }

  const ctx = await secretarioDaAcao();
  if (!ctx)
    return {
      status: "erro",
      mensagem: "Apenas o secretário pode alterar grupos.",
    };
  const { supabase, pessoa } = ctx;

  const { error } = id
    ? await supabase
        .from("grupos")
        .update({ nome, superintendente_id: superintendenteId })
        .eq("id", id)
        .eq("congregacao_id", pessoa.congregacao_id)
    : await supabase.from("grupos").insert({
        nome,
        superintendente_id: superintendenteId,
        congregacao_id: pessoa.congregacao_id,
      });

  if (error) {
    console.error("Erro ao salvar grupo:", error);
    const mensagem =
      error.code === "23505"
        ? "Já existe um grupo com esse nome."
        : mensagemDoBanco(error, "Não foi possível salvar o grupo.");
    return { status: "erro", mensagem };
  }

  refresh();
  return {
    status: "sucesso",
    mensagem: id ? "Grupo atualizado." : "Grupo criado.",
  };
}

/** Exclui um grupo vazio (pessoas precisam ser movidas antes). */
export async function excluirGrupo(_prev: GrupoState, formData: FormData): Promise<GrupoState> {
  const id = Number(formData.get("id") ?? "");
  if (!Number.isInteger(id) || id <= 0) return { status: "erro", mensagem: "Grupo inválido." };

  const ctx = await secretarioDaAcao();
  if (!ctx)
    return {
      status: "erro",
      mensagem: "Apenas o secretário pode alterar grupos.",
    };
  const { supabase, pessoa } = ctx;

  const { count, error: erroContagem } = await supabase
    .from("pessoas")
    .select("id", { count: "exact", head: true })
    .eq("grupo_id", id);
  if (erroContagem) return { status: "erro", mensagem: "Não foi possível verificar o grupo." };
  if (count && count > 0) {
    return {
      status: "erro",
      mensagem: "Mova os publicadores deste grupo (inclusive inativos) antes de excluí-lo.",
    };
  }

  const { error } = await supabase.from("grupos").delete().eq("id", id).eq("congregacao_id", pessoa.congregacao_id);

  if (error) {
    console.error("Erro ao excluir grupo:", error);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível excluir o grupo."),
    };
  }

  refresh();
  return { status: "sucesso", mensagem: "Grupo excluído." };
}
