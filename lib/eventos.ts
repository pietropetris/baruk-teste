// Eventos da congregação (migração 036): cadastrados pelo secretário, vistos
// por todos e avisados a cada pessoa conforme a escolha dela (área Lembretes).
// Sem nada de servidor.

export type TipoEvento =
  | "reuniao_especial"
  | "assembleia"
  | "congresso"
  | "visita_superintendente"
  | "memorial"
  | "saida_especial"
  | "mutirao"
  | "outro";

export const TIPOS_EVENTO: { tipo: TipoEvento; rotulo: string }[] = [
  { tipo: "reuniao_especial", rotulo: "Reunião especial" },
  { tipo: "assembleia", rotulo: "Assembleia" },
  { tipo: "congresso", rotulo: "Congresso" },
  { tipo: "visita_superintendente", rotulo: "Visita do superintendente de circuito" },
  { tipo: "memorial", rotulo: "Celebração da Morte de Cristo" },
  { tipo: "saida_especial", rotulo: "Saída de campo especial" },
  { tipo: "mutirao", rotulo: "Mutirão" },
  { tipo: "outro", rotulo: "Outro" },
];

export const ROTULO_EVENTO: Record<TipoEvento, string> = Object.fromEntries(
  TIPOS_EVENTO.map((t) => [t.tipo, t.rotulo]),
) as Record<TipoEvento, string>;

export const tipoEventoValido = (v: unknown): v is TipoEvento => TIPOS_EVENTO.some((t) => t.tipo === v);

export type Evento = {
  id: number;
  tipo: TipoEvento;
  titulo: string | null;
  /** "AAAA-MM-DD" */
  data: string;
  /** "HH:MM:SS" */
  hora: string;
  observacao: string | null;
};

export const COLUNAS_EVENTO = "id, tipo, titulo, data, hora, observacao";

/** Nome mostrado: o título, se houver, senão o do tipo. */
export const nomeDoEvento = (e: Pick<Evento, "tipo" | "titulo">) => e.titulo?.trim() || ROTULO_EVENTO[e.tipo];

/** "19:30:00" → "19:30". */
export const horaCurta = (h: string) => h.slice(0, 5);

/** "2026-11-14" → "sábado, 14/11". */
export function dataCurta(data: string): string {
  const [a, m, d] = data.split("-").map(Number);
  const dia = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(a, m - 1, d)));
  return `${dia}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

/** Opções de "avisar quantos dias antes". */
export const DIAS_ANTES_EVENTO: { valor: number; rotulo: string }[] = [
  { valor: 0, rotulo: "No dia do evento" },
  { valor: 1, rotulo: "1 dia antes" },
  { valor: 2, rotulo: "2 dias antes" },
  { valor: 7, rotulo: "1 semana antes" },
];
