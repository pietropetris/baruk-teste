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
  tipo: "casa" | "moradia_irmao" | "salao" | "predio" | "condominio" | "unidade";
  divisao_id: string | null;
  /** Prédio (da unidade) ou condomínio (da casa); migração 041. Ausente em cópias antigas. */
  pai_id?: string | null;
  /** Nome do prédio ou condomínio (migração 042). */
  nome?: string | null;
  /** Falso no prédio que tem unidades e no condomínio: não se marca (cópias antigas: ausente = marcável). */
  marcavel?: boolean;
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

// Capitães (migração 038) ---------------------------------------------------------
// O dirigente compartilha uma quadra/parte ou um conjunto de casas com um
// publicador, que marca as casas dele. Regras e janela no banco.

export type Capitao = { id: string; nome: string };

export type Compartilhamento = {
  id: string;
  capitao_id: string;
  capitao_nome: string;
  divisao_nome: string | null;
  casas: number;
  marcadas: number;
};

export async function listarCapitaesPossiveis(): Promise<Capitao[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("capitaes_possiveis");
  if (error) {
    console.error("Erro ao listar os possíveis capitães:", error.code, error.message);
    return [];
  }
  return (data ?? []) as Capitao[];
}

export async function listarCompartilhamentos(saida: number, semana: string): Promise<Compartilhamento[]> {
  if (!Number.isInteger(saida) || !semanaValida(semana)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("compartilhamentos_da_saida", { saida, semana_ref: semana });
  if (error) {
    console.error("Erro ao listar os compartilhamentos:", error.code, error.message);
    return [];
  }
  return (data ?? []) as Compartilhamento[];
}

export async function compartilharTerritorio(dados: {
  saida: number;
  semana: string;
  capitao: string;
  divisao: string | null;
  casas: string[];
}): Promise<{ ok: boolean; mensagem: string }> {
  if (
    !Number.isInteger(dados?.saida) ||
    !semanaValida(dados?.semana) ||
    !UUID.test(String(dados?.capitao)) ||
    (dados.divisao !== null && !UUID.test(String(dados.divisao))) ||
    !Array.isArray(dados.casas) ||
    dados.casas.length > 500 ||
    !dados.casas.every((c) => UUID.test(String(c)))
  ) {
    return { ok: false, mensagem: "Dados inválidos." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("compartilhar_territorio", {
    saida: dados.saida,
    semana_ref: dados.semana,
    capitao: dados.capitao,
    divisao: dados.divisao,
    casas: dados.divisao ? null : dados.casas,
  });
  if (error) {
    console.error("Erro ao compartilhar o território:", error.code, error.message);
    return { ok: false, mensagem: mensagemDoBanco(error, "Não foi possível compartilhar.") };
  }
  refresh();
  return { ok: true, mensagem: "Compartilhado. O capitão será avisado." };
}

export async function removerCompartilhamento(id: string): Promise<{ ok: boolean; mensagem: string }> {
  if (!UUID.test(String(id))) return { ok: false, mensagem: "Dados inválidos." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("remover_compartilhamento", { comp: id });
  if (error) {
    console.error("Erro ao remover o compartilhamento:", error.code, error.message);
    return { ok: false, mensagem: mensagemDoBanco(error, "Não foi possível remover.") };
  }
  refresh();
  return { ok: true, mensagem: "Compartilhamento removido." };
}

export async function carregarTerritorioCapitao(
  compartilhamento: string,
): Promise<{ territorio?: TerritorioCampo; erro?: string }> {
  if (!UUID.test(String(compartilhamento))) return { erro: "Compartilhamento inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("compartilhamento_para_capitao", { comp: compartilhamento });
  if (error) {
    console.error("Erro ao carregar o território do capitão:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível carregar a parte compartilhada.") };
  }
  return { territorio: data as TerritorioCampo };
}

export async function registrarCasasCapitao(
  compartilhamento: string,
  casas: { imovel: string; estado: EstadoCasa }[],
): Promise<{ ok: boolean; mensagem: string }> {
  if (
    !UUID.test(String(compartilhamento)) ||
    !Array.isArray(casas) ||
    casas.length > 5000 ||
    !casas.every((c) => UUID.test(String(c?.imovel)) && (c.estado === "feito" || c.estado === "nao_encontrado"))
  ) {
    return { ok: false, mensagem: "Dados inválidos." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("registrar_casas_capitao", { comp: compartilhamento, casas });
  if (error) {
    console.error("Erro ao registrar as casas do capitão:", error.code, error.message);
    return { ok: false, mensagem: mensagemDoBanco(error, "Não foi possível salvar as marcações.") };
  }
  refresh();
  return { ok: true, mensagem: "Marcações salvas. O dirigente as vê no mapa dele." };
}

// Não houve campo (migração 040) --------------------------------------------------
// O dirigente informa de uma vez que a saída dele não aconteceu; a unidade
// designada volta para a sequência. Registrar o trabalho depois desfaz a marca.

export async function registrarSemCampo(
  saida: number,
  semana: string,
  motivo: string,
): Promise<{ ok: boolean; mensagem: string }> {
  if (!Number.isInteger(saida) || !semanaValida(semana) || typeof motivo !== "string") {
    return { ok: false, mensagem: "Dados inválidos." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("registrar_sem_campo", {
    saida,
    semana_ref: semana,
    motivo_texto: motivo.trim().slice(0, 200),
  });
  if (error) {
    console.error("Erro ao registrar que não houve campo:", error.code, error.message);
    return { ok: false, mensagem: mensagemDoBanco(error, "Não foi possível registrar.") };
  }
  refresh();
  return { ok: true, mensagem: "Registrado: não houve campo nesta saída." };
}

export async function desfazerSemCampo(saida: number, semana: string): Promise<{ ok: boolean; mensagem: string }> {
  if (!Number.isInteger(saida) || !semanaValida(semana)) return { ok: false, mensagem: "Dados inválidos." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("desfazer_sem_campo", { saida, semana_ref: semana });
  if (error) {
    console.error("Erro ao desfazer o registro de sem campo:", error.code, error.message);
    return { ok: false, mensagem: mensagemDoBanco(error, "Não foi possível desfazer.") };
  }
  refresh();
  return { ok: true, mensagem: "Registro desfeito." };
}
