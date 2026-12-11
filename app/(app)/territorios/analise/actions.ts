"use server";

import type { MultiPolygon, Polygon } from "geojson";
import { mensagemDoBanco } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import type { AtividadeBruta } from "@/lib/territorios/analise";

// Análise de territórios (migração 048). Quem pode ver é conferido no banco
// (analisa_territorios_da: comissão, servo de territórios e SGs).

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PedidoAnalise =
  { modo: "registro"; de: string; ate: string } | { modo: "ultima" } | { modo: "medias"; meses: 3 | 6 | 12 };

export type ResultadoAtividades = { ok: true; atividades: AtividadeBruta[] } | { ok: false; mensagem: string };

const hojeBrasilia = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

function mesesAtras(hoje: string, meses: number): string {
  const [a, m, d] = hoje.split("-").map(Number);
  const data = new Date(Date.UTC(a, m - 1 - meses, 1));
  const ultimo = new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth() + 1, 0)).getUTCDate();
  data.setUTCDate(Math.min(d, ultimo));
  return data.toISOString().slice(0, 10);
}

export async function carregarAtividades(pedido: PedidoAnalise): Promise<ResultadoAtividades> {
  let desde: string;
  let ate: string;
  let ultimas = false;
  if (pedido?.modo === "registro") {
    if (!DATA.test(String(pedido.de)) || !DATA.test(String(pedido.ate)) || pedido.de > pedido.ate) {
      return { ok: false, mensagem: "Escolha uma data ou um período válido." };
    }
    desde = pedido.de;
    ate = pedido.ate;
  } else if (pedido?.modo === "ultima") {
    desde = "2000-01-01";
    ate = hojeBrasilia();
    ultimas = true;
  } else if (pedido?.modo === "medias" && [3, 6, 12].includes(pedido.meses)) {
    ate = hojeBrasilia();
    desde = mesesAtras(ate, pedido.meses);
  } else {
    return { ok: false, mensagem: "Pedido inválido." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("analise_atividades", {
    desde,
    ate,
    so_ultimas: ultimas,
  });
  if (error) {
    console.error("Erro na análise dos territórios:", error.code, error.message);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível carregar a análise."),
    };
  }
  return { ok: true, atividades: (data ?? []) as AtividadeBruta[] };
}

export type MapaAnalise = {
  territorios: {
    id: string;
    numero: string;
    nome: string | null;
    limite: MultiPolygon;
    divisoes: {
      id: string;
      nome: string;
      ordem: number;
      contorno: MultiPolygon;
    }[];
  }[];
  casas: {
    atividade: string;
    id: string;
    tipo: string;
    estado: "feito" | "nao_encontrado" | "pendente" | "nao_visitar";
    contorno: Polygon;
  }[];
};

export async function carregarMapaAnalise(
  atividades: string[],
): Promise<{ ok: true; mapa: MapaAnalise } | { ok: false; mensagem: string }> {
  if (!Array.isArray(atividades) || atividades.length > 400 || !atividades.every((a) => UUID.test(String(a)))) {
    return { ok: false, mensagem: "Atividades inválidas." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("analise_mapa", { atividades });
  if (error) {
    console.error("Erro no mapa da análise:", error.code, error.message);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível carregar o mapa."),
    };
  }
  return { ok: true, mapa: data as MapaAnalise };
}
