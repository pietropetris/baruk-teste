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
  | "manutencao_salao"
  | "recreacao"
  | "outro";

export const TIPOS_EVENTO: { tipo: TipoEvento; rotulo: string }[] = [
  { tipo: "assembleia", rotulo: "Assembleia" },
  { tipo: "memorial", rotulo: "Celebração da Morte de Cristo" },
  { tipo: "congresso", rotulo: "Congresso" },
  { tipo: "manutencao_salao", rotulo: "Manutenção do Salão do Reino" },
  { tipo: "recreacao", rotulo: "Recreação da Congregação" },
  { tipo: "reuniao_especial", rotulo: "Reunião especial" },
  { tipo: "saida_especial", rotulo: "Saída de campo especial" },
  { tipo: "visita_superintendente", rotulo: "Visita do superintendente de circuito" },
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
  /** "HH:MM:SS"; opcional. */
  hora: string | null;
  /** Término, para eventos de vários dias ("AAAA-MM-DD"); opcional. */
  data_fim: string | null;
  /** "HH:MM:SS"; opcional. */
  hora_fim: string | null;
  observacao: string | null;
};

export const COLUNAS_EVENTO = "id, tipo, titulo, data, hora, data_fim, hora_fim, observacao";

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

/** "sábado, 14/11 às 09:00 até domingo, 15/11 às 17:00"; horas e término só se houver. */
export function quandoDoEvento(e: Pick<Evento, "data" | "hora" | "data_fim" | "hora_fim">): string {
  const inicio = `${dataCurta(e.data)}${e.hora ? ` às ${horaCurta(e.hora)}` : ""}`;
  const mesmoDia = !e.data_fim || e.data_fim === e.data;
  if (mesmoDia) {
    if (!e.hora_fim) return inicio;
    return `${dataCurta(e.data)}, ${e.hora ? `das ${horaCurta(e.hora)} às` : "até as"} ${horaCurta(e.hora_fim)}`;
  }
  return `${inicio} até ${dataCurta(e.data_fim!)}${e.hora_fim ? ` às ${horaCurta(e.hora_fim)}` : ""}`;
}

/** Lembretes de evento (migração 043): até 3 por pessoa, de 0 (no dia) a 180 dias (cerca de 6 meses) antes. */
export const MAX_LEMBRETES_EVENTO = 3;
export const MAX_DIAS_ANTES_EVENTO = 180;

/** Antecedências prontas (em dias); qualquer outra de 0 a 180 vale como "outro número de dias". */
export const DIAS_ANTES_EVENTO: { valor: number; rotulo: string }[] = [
  { valor: 0, rotulo: "No dia do evento" },
  { valor: 1, rotulo: "1 dia antes" },
  { valor: 2, rotulo: "2 dias antes" },
  { valor: 3, rotulo: "3 dias antes" },
  { valor: 7, rotulo: "1 semana antes" },
  { valor: 14, rotulo: "2 semanas antes" },
  { valor: 21, rotulo: "3 semanas antes" },
  { valor: 30, rotulo: "1 mês antes" },
  { valor: 60, rotulo: "2 meses antes" },
  { valor: 90, rotulo: "3 meses antes" },
  { valor: 120, rotulo: "4 meses antes" },
  { valor: 150, rotulo: "5 meses antes" },
  { valor: 180, rotulo: "6 meses antes" },
];

/** "1 dia antes", "10 dias antes", "1 semana antes"… */
export const rotuloAntecedencia = (dias: number) =>
  DIAS_ANTES_EVENTO.find((d) => d.valor === dias)?.rotulo ?? `${dias} ${dias === 1 ? "dia" : "dias"} antes`;
