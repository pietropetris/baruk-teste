"use server";

import { refresh } from "next/cache";
import { mensagemDoBanco } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

// Territórios (migração 028): as regras e a validação do desenho ficam nas
// funções do banco (salvar_territorio, excluir_territorio); aqui só se
// confere o formato e traduz o resultado.

export type TerritorioState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
  /** Território salvo (para continuar selecionado). */
  id?: string;
  /** Números dos territórios que se sobrepõem ao salvo. */
  sobrepostos?: string[];
  /** Valores enviados (o React limpa o formulário após cada envio). */
  valores?: { numero: string; nome: string; tipo: string; observacoes: string };
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function salvarTerritorio(_prev: TerritorioState, formData: FormData): Promise<TerritorioState> {
  const id = String(formData.get("id") ?? "");
  const valores = {
    numero: String(formData.get("numero") ?? "").trim(),
    nome: String(formData.get("nome") ?? "").trim(),
    tipo: String(formData.get("tipo") ?? "urbano"),
    observacoes: String(formData.get("observacoes") ?? "").trim(),
  };
  const erro = (mensagem: string): TerritorioState => ({ status: "erro", mensagem, valores, id: id || undefined });

  if (id !== "" && !UUID.test(id)) return erro("Território inválido.");
  if (!valores.numero) return erro("Informe o número do território.");

  let limite: unknown;
  try {
    limite = JSON.parse(String(formData.get("limite") ?? ""));
  } catch {
    return erro("Desenhe o limite do território no mapa.");
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_territorio", {
    territorio: id || null,
    numero_territorio: valores.numero,
    nome_territorio: valores.nome,
    tipo_territorio: valores.tipo,
    observacoes_territorio: valores.observacoes,
    limite_geojson: limite,
  });

  if (error) {
    console.error("Erro ao salvar território:", error.code, error.message);
    return erro(mensagemDoBanco(error, "Não foi possível salvar o território."));
  }

  const resultado = data as { id: string; sobrepostos: string[] };
  refresh();
  return {
    status: "sucesso",
    mensagem: `Território ${valores.numero} salvo.`,
    id: resultado.id,
    sobrepostos: resultado.sobrepostos,
  };
}

export async function excluirTerritorio(id: string): Promise<{ erro?: string }> {
  if (!UUID.test(id)) return { erro: "Território inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("excluir_territorio", { territorio: id });
  if (error) {
    console.error("Erro ao excluir território:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível excluir o território.") };
  }
  refresh();
  return {};
}
