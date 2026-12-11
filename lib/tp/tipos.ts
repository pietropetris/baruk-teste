import { Presentation, ShoppingCart, Table2, type LucideIcon } from "lucide-react";

// Testemunho público (migração 053): carrinhos, displays e mesas de publicações.

export type TipoFerramenta = "carrinho" | "display" | "mesa";

export const FERRAMENTAS: TipoFerramenta[] = ["carrinho", "display", "mesa"];

export const ROTULO_FERRAMENTA: Record<TipoFerramenta, { singular: string; plural: string; icone: LucideIcon }> = {
  carrinho: { singular: "Carrinho", plural: "Carrinhos", icone: ShoppingCart },
  display: { singular: "Display", plural: "Displays", icone: Presentation },
  mesa: { singular: "Mesa", plural: "Mesas", icone: Table2 },
};

export type Equipamento = {
  id: string;
  tipo: TipoFerramenta;
  nome: string;
  grupo_id: number | null;
  status: "disponivel" | "manutencao";
  motivo: string | null;
};

export type PontoTP = {
  id: string;
  nome: string;
  lon: number;
  lat: number;
  observacoes: string | null;
  /** Tipos de trabalho que o ponto aceita (migração 056). */
  ferramentas: TipoFerramenta[];
};

export type PermissoesTP = { equipamentos: boolean; cadastrar: boolean; pontos: boolean; designar: boolean };

/** Um tipo de equipamento num horário e quantas unidades (migração 057). */
export type ItemTP = { tipo: TipoFerramenta; quantidade: number };

/** "1 carrinho + 2 mesas". */
export function resumoItens(itens: ItemTP[]): string {
  return itens
    .map((i) => {
      const { singular, plural } = ROTULO_FERRAMENTA[i.tipo];
      return `${i.quantidade} ${(i.quantidade === 1 ? singular : plural).toLowerCase()}`;
    })
    .join(" + ");
}

export type TurnoTP = {
  turno_id: string;
  ponto_id: string;
  ponto_nome: string;
  fixo: boolean;
  data_local: string;
  dia_semana: number;
  inicio: string;
  fim: string;
  saida_id: number | null;
  /** Ocasião do horário avulso ("Campanha", "Evento"…). */
  ocasiao: string | null;
  /** Equipamentos do horário: tipo e quantidade de cada um. */
  itens: ItemTP[];
  pessoas: { id: string; nome: string }[];
};

/** "18:00:00" → "18:00". */
export const horaTP = (h: string) => h.slice(0, 5);

/** Um horário de testemunho público para a tela de edição (tp_programacao, migração 056). */
export type ProgramacaoTP = {
  turno_id: string;
  ponto_id: string;
  ponto_nome: string;
  fixo: boolean;
  /** Avulso: a data. Fixo: nulo. */
  data_local: string | null;
  dia_semana: number;
  inicio: string;
  fim: string;
  vigencia_desde: string;
  vigencia_ate: string | null;
  /** Ligado ao modelo de uma saída de campo (nulo = testemunho público fora de saída). */
  saida_id: number | null;
  semana: string | null;
  ocasiao: string | null;
  itens: ItemTP[];
  pessoas: { id: string; nome: string }[];
};

/** Minutos desde 0h de "HH:MM" ou "HH:MM:SS". */
export const minutosDe = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/** 540 → "09:00". */
export const horaDeMinutos = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
