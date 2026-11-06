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

/** Ordem natural dos números ("2" antes de "10"). */
export function compararNumero(a: string, b: string): number {
  return a.localeCompare(b, "pt-BR", { numeric: true });
}
