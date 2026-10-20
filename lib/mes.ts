// Utilitários de mês de relatório. Um mês é representado como "YYYY-MM".

const FUSO = "America/Sao_Paulo";

export function mesAtual(): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const ano = partes.find((p) => p.type === "year")!.value;
  const mes = partes.find((p) => p.type === "month")!.value;
  return `${ano}-${mes}`;
}

export function mesValido(valor: unknown): valor is string {
  return typeof valor === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor);
}

/** "2026-10" → "2026-10-01" (formato da coluna `mes` no banco). */
export function paraData(mes: string): string {
  return `${mes}-01`;
}

/** "2026-10" → "outubro de 2026" */
export function rotuloMes(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(ano, m - 1, 1)));
}

/** "2026-10" → "Outubro de 2026" (para títulos; o CSS `capitalize` daria "De"). */
export function rotuloMesTitulo(mes: string): string {
  const rotulo = rotuloMes(mes);
  return rotulo.charAt(0).toUpperCase() + rotulo.slice(1);
}

/** Soma (ou subtrai) meses: deslocarMes("2026-01", -1) → "2025-12" */
export function deslocarMes(mes: string, delta: number): string {
  const [ano, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(ano, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Meses que o publicador ainda pode enviar/editar: [anterior, atual]. */
export function mesesAbertos(): [string, string] {
  const atual = mesAtual();
  return [deslocarMes(atual, -1), atual];
}

/** Último mês fechado: o padrão das telas, já que o relatório se envia após o mês. */
export function ultimoMesFechado(): string {
  return deslocarMes(mesAtual(), -1);
}

/** O mês ainda está em andamento? Antes de terminar, falta de relatório é "Em aberto", não "Pendente". */
export function mesEmAndamento(mes: string): boolean {
  return mes >= mesAtual();
}

// Ano de serviço: de setembro a agosto. Identificado pelo ano em que começa
// (2026 = set/2026 a ago/2027).

/** Ano de serviço de um mês: "2026-10" → 2026; "2027-03" → 2026. */
export function anoDeServico(mes: string): number {
  const [ano, m] = mes.split("-").map(Number);
  return m >= 9 ? ano : ano - 1;
}

/** Os 12 meses do ano de serviço, de setembro a agosto. */
export function mesesDoAnoDeServico(inicio: number): string[] {
  return Array.from({ length: 12 }, (_, i) => deslocarMes(`${inicio}-09`, i));
}

/** 2026 → "2026–2027" */
export function rotuloAnoDeServico(inicio: number): string {
  return `${inicio}–${inicio + 1}`;
}

export function formatarDataHora(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: FUSO,
  }).format(new Date(iso));
}

/** "2026-04-15T13:00:00Z" → "15/04/2026" (horário de Brasília). */
export function formatarData(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: FUSO }).format(new Date(iso));
}

/** Tempo desde a data: "hoje", "ontem", "12 dias atrás", "6 meses atrás", "2 anos atrás". */
export function tempoDecorrido(iso: string, agora: Date = new Date()): string {
  const dia = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const [a1, m1, d1] = dia(new Date(iso)).split("-").map(Number);
  const [a2, m2, d2] = dia(agora).split("-").map(Number);
  const dias = Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86_400_000);
  if (dias <= 0) return "hoje";
  if (dias === 1) return "ontem";
  const meses = (a2 - a1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  if (meses < 1) return `${dias} dias atrás`;
  if (meses < 12) return meses === 1 ? "1 mês atrás" : `${meses} meses atrás`;
  const anos = Math.floor(meses / 12);
  return anos === 1 ? "1 ano atrás" : `${anos} anos atrás`;
}

/** Dia do mês hoje, no horário de Brasília (1 a 31). */
export function diaAtual(): number {
  return Number(
    new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, day: "numeric" }).format(new Date()),
  );
}

/** Hora cheia agora, no horário de Brasília (0 a 23). */
export function horaAtual(): number {
  return Number(
    new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, hour: "numeric", hourCycle: "h23" }).format(new Date()),
  );
}

/** Data de hoje no horário de Brasília, "AAAA-MM-DD". */
export function dataAtual(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

/** "AAAA-MM-DD" válida (dia existente no mês)? */
export function dataValida(valor: unknown): valor is string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [a, m, d] = valor.split("-").map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  return data.getUTCFullYear() === a && data.getUTCMonth() === m - 1 && data.getUTCDate() === d;
}

/** "2026-10-20" → "20/10/2026". */
export function formatarDia(data: string): string {
  const [a, m, d] = data.split("-");
  return `${d}/${m}/${a}`;
}

/** "2026-10-20" → "terça-feira". */
export function diaDaSemana(data: string): string {
  const [a, m, d] = data.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(a, m - 1, d)));
}
