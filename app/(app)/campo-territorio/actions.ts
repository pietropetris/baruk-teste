"use server";

import { refresh } from "next/cache";
import type { MultiPolygon, Polygon } from "geojson";
import { semanaValida } from "@/lib/designacoes/semana";
import { mensagemDoBanco } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

// Trabalho do território no campo (migração 033). As regras (quem é o
// dirigente, janela da semana, casas do território, "não visitar", motivo
// da mudança) ficam no banco: registrar_trabalho e as funções de leitura.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type EstadoCasa = "feito" | "nao_encontrado";

export type CasaCampo = {
  id: string;
  contorno: Polygon;
  numero: string | null;
  observacoes: string | null;
  nao_visitar: boolean;
  tipo: "casa" | "moradia_irmao" | "salao";
  divisao_id: string | null;
  estado: EstadoCasa | null;
};

export type TerritorioCampo = {
  id: string;
  numero: string;
  nome: string | null;
  tipo: "urbano" | "rural";
  limite: MultiPolygon;
  divisoes: { id: string; nome: string; ordem: number; contorno: MultiPolygon }[];
  casas: CasaCampo[];
};

export async function carregarTerritorioCampo(
  territorio: string,
  saida: number,
  semana: string,
): Promise<{ territorio?: TerritorioCampo; erro?: string }> {
  if (!UUID.test(territorio) || !Number.isInteger(saida) || !semanaValida(semana)) {
    return { erro: "Território inválido." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("territorio_para_campo", {
    territorio,
    saida,
    semana_ref: semana,
  });
  if (error) {
    console.error("Erro ao carregar o território do campo:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível carregar o território.") };
  }
  return { territorio: data as TerritorioCampo };
}

export type TrabalhoEnviado = {
  saida: number;
  semana: string;
  territorio: string;
  divisao: string | null;
  concluida: boolean;
  motivo: string;
  casas: { imovel: string; estado: EstadoCasa }[];
};

export async function registrarTrabalho(
  dados: TrabalhoEnviado,
): Promise<{ ok: true; mensagem: string } | { ok: false; mensagem: string }> {
  if (
    !Number.isInteger(dados?.saida) ||
    !semanaValida(dados?.semana) ||
    !UUID.test(String(dados?.territorio)) ||
    (dados.divisao !== null && !UUID.test(String(dados.divisao))) ||
    !Array.isArray(dados.casas) ||
    dados.casas.length > 5000 ||
    !dados.casas.every(
      (c) => UUID.test(String(c?.imovel)) && (c.estado === "feito" || c.estado === "nao_encontrado"),
    )
  ) {
    return { ok: false, mensagem: "Dados inválidos." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("registrar_trabalho", {
    saida: dados.saida,
    semana_ref: dados.semana,
    territorio_trabalhado: dados.territorio,
    divisao_trabalhada: dados.divisao,
    trabalho_concluido: dados.concluida === true,
    motivo_mudanca: String(dados.motivo ?? "").slice(0, 1000),
    casas: dados.casas,
  });
  if (error) {
    console.error("Erro ao registrar o trabalho:", error.code, error.message);
    return { ok: false, mensagem: mensagemDoBanco(error, "Não foi possível registrar o trabalho.") };
  }
  refresh();
  const r = data as { diferente: boolean; ciclo_concluido: boolean };
  return {
    ok: true,
    mensagem: r.ciclo_concluido
      ? "Trabalho registrado. O território foi todo coberto: o ciclo recomeça."
      : "Trabalho registrado.",
  };
}
