import type { MultiPolygon, Polygon } from "geojson";

/** Território como vem de territorios_mapa (migração 028). */
export type Territorio = {
  id: string;
  numero: string;
  nome: string | null;
  tipo: "urbano" | "rural";
  observacoes: string | null;
  limite: MultiPolygon;
  area_m2: number;
  atualizado_em: string;
};

export type LimiteDesenhado = Polygon | MultiPolygon;

/** "12.300 m²" ou "1,25 km²". */
export function formatarArea(m2: number): string {
  if (m2 >= 1_000_000) {
    return `${(m2 / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} km²`;
  }
  return `${Math.round(m2).toLocaleString("pt-BR")} m²`;
}

/** Como chamar as divisões internas: quadras no urbano, partes no rural (migração 031). */
export function rotuloDivisao(tipo: Territorio["tipo"]) {
  return tipo === "rural"
    ? { singular: "parte", plural: "partes", nova: "Nova parte", exemplo: "Parte A" }
    : { singular: "quadra", plural: "quadras", nova: "Nova quadra", exemplo: "Quadra 1" };
}

/** Ordem natural dos números ("2" antes de "10"). */
export function compararNumero(a: string, b: string): number {
  return a.localeCompare(b, "pt-BR", { numeric: true });
}

/** Unidade designada a uma saída de campo (territorios_da_semana, migração 033). */
export type TerritorioDaSaida = {
  saida_id: number;
  territorio_numero: string;
  territorio_nome: string | null;
  territorio_tipo: Territorio["tipo"];
  divisao_nome: string | null;
  trabalhado: boolean;
  diferente: boolean;
};

/** Território para escolher (territorios_para_campo, migração 033). */
export type TerritorioOpcao = {
  id: string;
  numero: string;
  nome: string | null;
  tipo: Territorio["tipo"];
  divisoes: { id: string; nome: string }[];
  casas: number;
};

/** "Território 12 · Quadra 3". */
export function rotuloUnidade(numero: string, nome: string | null, divisao: string | null) {
  return `Território ${numero}${nome ? ` · ${nome}` : ""}${divisao ? ` · ${divisao}` : ""}`;
}
