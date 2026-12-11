"use server";

import { refresh } from "next/cache";
import { mensagemDoBanco } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

/** Grupo de campo do território (migração 051); nulo = a congregação toda. */
export async function definirGrupoTerritorio(
  territorio: string,
  grupo: number | null,
): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(territorio)))
    return { ok: false, mensagem: "Território inválido." };
  if (grupo !== null && !Number.isInteger(grupo)) return { ok: false, mensagem: "Grupo inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_grupo_territorio", {
    territorio_alvo: territorio,
    grupo_alvo: grupo,
  });
  if (error) {
    console.error("Erro ao definir o grupo do território:", error.code, error.message);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível salvar o grupo do território."),
    };
  }
  refresh();
  return { ok: true };
}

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
  const erro = (mensagem: string): TerritorioState => ({
    status: "erro",
    mensagem,
    valores,
    id: id || undefined,
  });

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
  const { error } = await supabase.rpc("excluir_territorio", {
    territorio: id,
  });
  if (error) {
    console.error("Erro ao excluir território:", error.code, error.message);
    return {
      erro: mensagemDoBanco(error, "Não foi possível excluir o território."),
    };
  }
  refresh();
  return {};
}

// ---- Casas (migração 030) -------------------------------------------------------

/** Prédio e condomínio (migração 041): unidade só existe dentro de um prédio. */
export type TipoImovel = "casa" | "moradia_irmao" | "salao" | "predio" | "condominio" | "unidade";

export type Imovel = {
  id: string;
  contorno: import("geojson").Polygon;
  origem: "manual" | "osm" | "vida_google" | "vida_microsoft" | "vida_osm";
  numero: string | null;
  observacoes: string | null;
  nao_visitar: boolean;
  /** Quadra ou parte que contém a casa (calculado pelo banco, migração 031). */
  divisao_id: string | null;
  /** Casa comum, moradia de irmão (azul no mapa) ou Salão do Reino (verde); migração 032. */
  tipo: TipoImovel;
  /** Prédio (da unidade) ou condomínio (da casa), migração 041. */
  pai_id: string | null;
  /** Falso no prédio que tem unidades e no condomínio. */
  marcavel: boolean;
  /** Nome do prédio ou condomínio (migração 042). */
  nome: string | null;
  /** Onde a unidade fica: bloco e andar (0 = térreo), migração 042. */
  bloco: string | null;
  andar: number | null;
};

export async function carregarImoveis(territorio: string): Promise<{ imoveis?: Imovel[]; erro?: string }> {
  if (!UUID.test(territorio)) return { erro: "Território inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("imoveis_do_territorio", {
    territorio,
  });
  if (error) {
    console.error("Erro ao carregar casas:", error.code, error.message);
    return {
      erro: mensagemDoBanco(error, "Não foi possível carregar as casas."),
    };
  }
  return { imoveis: (data ?? []) as Imovel[] };
}

export type ImovelState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
  id?: string;
};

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
    // Casas não têm observações (migração 040): o banco só aceita nulo.
    observacoes_imovel: "",
    // Só quem pode marcar "não visitar" tem a caixa habilitada; para os outros
    // o valor atual é mantido (nulo).
    tipo_imovel: ["casa", "moradia_irmao", "salao", "predio", "condominio"].includes(String(formData.get("tipo")))
      ? String(formData.get("tipo"))
      : null,
    nome_imovel: ["predio", "condominio"].includes(String(formData.get("tipo")))
      ? String(formData.get("nome") ?? "")
      : "",
    nao_visitar_imovel: formData.get("nao_visitar_editavel") === "1" ? formData.get("nao_visitar") === "on" : null,
  });
  if (error) {
    console.error("Erro ao salvar casa:", error.code, error.message);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível salvar a casa."),
    };
  }
  refresh();
  return { status: "sucesso", mensagem: "Casa salva.", id: data as string };
}

/** Lista completa de unidades de um prédio (migração 041); quem tem id é renomeado. */
export async function salvarUnidades(
  predio: string,
  unidades: {
    id: string | null;
    numero: string;
    bloco: string | null;
    andar: number | null;
  }[],
): Promise<{ erro?: string; total?: number }> {
  if (!UUID.test(predio) || !Array.isArray(unidades) || unidades.length > 500) return { erro: "Prédio inválido." };
  if (
    !unidades.every(
      (u) =>
        (u.id === null || UUID.test(u.id)) &&
        typeof u.numero === "string" &&
        (u.andar === null || Number.isInteger(u.andar)),
    )
  )
    return { erro: "Unidade inválida." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_unidades", {
    predio,
    unidades,
  });
  if (error) {
    console.error("Erro ao salvar unidades:", error.code, error.message);
    return {
      erro: mensagemDoBanco(error, "Não foi possível salvar as unidades."),
    };
  }
  refresh();
  return { total: data as number };
}

export async function excluirImoveis(
  territorio: string,
  ids: string[],
): Promise<{ erro?: string; excluidas?: number }> {
  if (!UUID.test(territorio) || !ids.every((i) => UUID.test(i))) return { erro: "Casa inválida." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("excluir_imoveis", {
    territorio,
    imoveis: ids,
  });
  if (error) {
    console.error("Erro ao excluir casas:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível excluir.") };
  }
  refresh();
  return { excluidas: data as number };
}

export type ResultadoLote = {
  inseridos: number;
  repetidos: number;
  fora: number;
  invalidos: number;
};

/** Um lote (até 500) de casas importadas; o navegador manda em sequência. */
export async function importarLote(
  territorio: string,
  lote: { contorno: import("geojson").Polygon; origem: string }[],
): Promise<{ resultado?: ResultadoLote; erro?: string }> {
  if (!UUID.test(territorio)) return { erro: "Território inválido." };
  if (!Array.isArray(lote) || lote.length === 0 || lote.length > 500) return { erro: "Lote inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("importar_imoveis", {
    territorio,
    imoveis: lote,
  });
  if (error) {
    console.error("Erro ao importar casas:", error.code, error.message);
    return {
      erro: mensagemDoBanco(error, "Não foi possível importar as casas."),
    };
  }
  return { resultado: data as ResultadoLote };
}

/** Depois do último lote: atualiza a página (contagens). */
export async function terminarImportacao() {
  refresh();
}

// ---- Quadras e partes (migração 031) ----------------------------------------------

export type Divisao = {
  id: string;
  nome: string;
  ordem: number;
  contorno: import("geojson").MultiPolygon;
  observacoes: string | null;
  casas: number;
  area_m2: number;
};

export async function carregarDivisoes(territorio: string): Promise<{ divisoes?: Divisao[]; erro?: string }> {
  if (!UUID.test(territorio)) return { erro: "Território inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("divisoes_do_territorio", {
    territorio,
  });
  if (error) {
    console.error("Erro ao carregar divisões:", error.code, error.message);
    return {
      erro: mensagemDoBanco(error, "Não foi possível carregar as quadras."),
    };
  }
  return { divisoes: (data ?? []) as Divisao[] };
}

export type DivisaoState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
  id?: string;
};

/** Nova quadra/parte (com contorno desenhado) ou dados de uma existente. */
export async function salvarDivisao(_prev: DivisaoState, formData: FormData): Promise<DivisaoState> {
  const id = String(formData.get("id") ?? "");
  const territorio = String(formData.get("territorio") ?? "");
  if (!UUID.test(territorio) || (id !== "" && !UUID.test(id))) return { status: "erro", mensagem: "Divisão inválida." };
  let contorno: unknown = null;
  const texto = String(formData.get("contorno") ?? "");
  if (texto) {
    try {
      contorno = JSON.parse(texto);
    } catch {
      return { status: "erro", mensagem: "Desenhe a divisão no mapa." };
    }
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("salvar_divisao", {
    divisao: id || null,
    territorio,
    nome_divisao: String(formData.get("nome") ?? ""),
    contorno_geojson: contorno,
    observacoes_divisao: String(formData.get("observacoes") ?? ""),
  });
  if (error) {
    console.error("Erro ao salvar divisão:", error.code, error.message);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível salvar."),
    };
  }
  refresh();
  return { status: "sucesso", mensagem: "Salvo.", id: data as string };
}

export async function excluirDivisao(territorio: string, divisao: string): Promise<{ erro?: string }> {
  if (!UUID.test(territorio) || !UUID.test(divisao)) return { erro: "Divisão inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("excluir_divisao", {
    territorio,
    divisao,
  });
  if (error) {
    console.error("Erro ao excluir divisão:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível excluir.") };
  }
  refresh();
  return {};
}

/** Nova sequência das quadras/partes (todas, na ordem). */
export async function reordenarDivisoes(territorio: string, ids: string[]): Promise<{ erro?: string }> {
  if (!UUID.test(territorio) || !ids.every((i) => UUID.test(i))) return { erro: "Divisão inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reordenar_divisoes", {
    territorio,
    divisoes: ids,
  });
  if (error) {
    console.error("Erro ao reordenar divisões:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível mudar a ordem.") };
  }
  refresh();
  return {};
}

// ---- "Não visitar" e histórico (migração 034) -------------------------------------

/** SS, servo de territórios e SGs marcam ou tiram "não visitar" sem editar a casa. */
export async function definirNaoVisitar(imovel: string, valor: boolean): Promise<{ erro?: string }> {
  if (!UUID.test(imovel) || typeof valor !== "boolean") return { erro: "Casa inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_nao_visitar", {
    imovel,
    valor,
  });
  if (error) {
    console.error("Erro ao definir não visitar:", error.code, error.message);
    return { erro: mensagemDoBanco(error, "Não foi possível salvar.") };
  }
  refresh();
  return {};
}

/** Linha do histórico. Para quem só vê, só data e unidade (o resto vem nulo do banco). */
export type TrabalhoHistorico = {
  data: string;
  unidade: string;
  concluida: boolean;
  diferente: boolean | null;
  dirigente: string | null;
  motivo: string | null;
  feitas: number | null;
  nao_encontradas: number | null;
  saida_dia: number | null;
  saida_horario: string | null;
};

export async function carregarHistorico(territorio: string): Promise<{ linhas?: TrabalhoHistorico[]; erro?: string }> {
  if (!UUID.test(territorio)) return { erro: "Território inválido." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("historico_territorio", {
    territorio,
  });
  if (error) {
    console.error("Erro ao carregar o histórico:", error.code, error.message);
    return {
      erro: mensagemDoBanco(error, "Não foi possível carregar o histórico."),
    };
  }
  return { linhas: (data ?? []) as TrabalhoHistorico[] };
}
