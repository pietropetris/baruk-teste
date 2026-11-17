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

export type PontoTP = { id: string; nome: string; lon: number; lat: number; observacoes: string | null };

export type PermissoesTP = { equipamentos: boolean; cadastrar: boolean; pontos: boolean; designar: boolean };

export type TurnoTP = {
  turno_id: string;
  ponto_id: string;
  ponto_nome: string;
  tipo: TipoFerramenta;
  fixo: boolean;
  data_local: string;
  dia_semana: number;
  inicio: string;
  fim: string;
  quantidade: number;
  saida_id: number | null;
  pessoas: { id: string; nome: string }[];
};

/** "18:00:00" → "18:00". */
export const horaTP = (h: string) => h.slice(0, 5);
