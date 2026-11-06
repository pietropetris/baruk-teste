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

// ---- Casas (migração 030) -------------------------------------------------------

export type Imovel = {
  id: string;
  contorno: import("geojson").Polygon;
  origem: "manual" | "osm" | "vida_google" | "vida_microsoft" | "vida_osm";
  numero: string | null;
  observacoes: string | null;
  nao_visitar: boolean;
};

export async function carregarImoveis(territorio: string): Promise<{ imoveis?: Imovel[]; erro?: string }> {
  if (!UUID.test(territorio)) return { erro: "Território inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("imoveis_do_territorio", { territorio });
  if (error) {
    console.error("Erro ao carregar casas:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível carregar as casas.") };
  }
  return { imoveis: (data ?? []) as Imovel[] };
}

export type ImovelState = { status: "idle" | "sucesso" | "erro"; mensagem?: string; id?: string };

/** Nova casa (com contorno desenhado) ou dados de uma existente. */
export async function salvarImovel(_prev: ImovelState, formData: FormData): Promise<ImovelState> {
  const id = String(formData.get("id") ?? "");
  const territorio = String(formData.get("territorio") ?? "");
  if (!UUID.test(territorio) || (id !== "" && !UUID.test(id))) return { status: "erro", mensagem: "Casa inválida." };
  let contorno: unknown = null;
  const texto = String(formData.get("contorno") ?? "");
  if (texto) {
    try {
      contorno = JSON.parse(texto);
    } catch {
      return { status: "erro", mensagem: "Desenhe a casa no mapa." };
    }
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_imovel", {
    imovel: id || null,
    territorio,
    contorno_geojson: contorno,
    numero_imovel: String(formData.get("numero") ?? ""),
    observacoes_imovel: String(formData.get("observacoes") ?? ""),
    nao_visitar_imovel: formData.get("nao_visitar") === "on",
  });
  if (error) {
    console.error("Erro ao salvar casa:", error.code, error.message);
    return { status: "erro", mensagem: mensagemDoBanco(error, "Não foi possível salvar a casa.") };
  }
  refresh();
  return { status: "sucesso", mensagem: "Casa salva.", id: data as string };
}

export async function excluirImoveis(territorio: string, ids: string[]): Promise<{ erro?: string; excluidas?: number }> {
  if (!UUID.test(territorio) || !ids.every((i) => UUID.test(i))) return { erro: "Casa inválida." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("excluir_imoveis", { territorio, imoveis: ids });
  if (error) {
    console.error("Erro ao excluir casas:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível excluir.") };
  }
  refresh();
  return { excluidas: data as number };
}

export type ResultadoLote = { inseridos: number; repetidos: number; fora: number; invalidos: number };

/** Um lote (até 500) de casas importadas; o navegador manda em sequência. */
export async function importarLote(
  territorio: string,
  lote: { contorno: import("geojson").Polygon; origem: string }[],
): Promise<{ resultado?: ResultadoLote; erro?: string }> {
  if (!UUID.test(territorio)) return { erro: "Território inválido." };
  if (!Array.isArray(lote) || lote.length === 0 || lote.length > 500) return { erro: "Lote inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("importar_imoveis", { territorio, imoveis: lote });
  if (error) {
    console.error("Erro ao importar casas:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível importar as casas.") };
  }
  return { resultado: data as ResultadoLote };
}

/** Depois do último lote: atualiza a página (contagens). */
export async function terminarImportacao() {
  refresh();
}
