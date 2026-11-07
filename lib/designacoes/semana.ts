// Semanas das designações: identificadas pela segunda-feira ("AAAA-MM-DD"),
// como no banco (migração 025). Datas no horário de Brasília.

const FUSO = "America/Sao_Paulo";

const paraUtc = (data: string) => {
  const [a, m, d] = data.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};
const paraTexto = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

/** Soma dias a uma data "AAAA-MM-DD". */
export function somarDias(data: string, dias: number): string {
  const d = paraUtc(data);
  d.setUTCDate(d.getUTCDate() + dias);
  return paraTexto(d);
}

/** Segunda-feira da semana de uma data. */
export function segundaDe(data: string): string {
  const dia = paraUtc(data).getUTCDay(); // 0 = domingo
  return somarDias(data, dia === 0 ? -6 : 1 - dia);
}

/** Segunda-feira da semana atual (Brasília). */
export function semanaAtual(): string {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
  return segundaDe(hoje);
}

/** "AAAA-MM-DD" que é uma segunda-feira válida. */
export function semanaValida(valor: unknown): valor is string {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const d = paraUtc(valor);
  return paraTexto(d) === valor && d.getUTCDay() === 1;
}

/** Semana da URL (?semana=) ou a atual. */
export function semanaDaUrl(valor: string | string[] | undefined): string {
  return semanaValida(valor) ? valor : semanaAtual();
}

export const deslocarSemana = (semana: string, semanas: number) => somarDias(semana, semanas * 7);

/** Semanas inteiras entre duas segundas (b − a). */
export function semanasEntre(a: string, b: string): number {
  return Math.round((paraUtc(b).getTime() - paraUtc(a).getTime()) / (7 * 86_400_000));
}

/** Data de um dia da semana (1 = segunda … 7 = domingo). */
export const diaDaSemana = (semana: string, dia: number) => somarDias(semana, dia - 1);

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "3 – 9 de nov. de 2026" (ou "29 de dez. – 4 de jan. de 2027"). */
export function rotuloSemana(semana: string): string {
  const fim = somarDias(semana, 6);
  const [a1, m1, d1] = semana.split("-").map(Number);
  const [a2, m2, d2] = fim.split("-").map(Number);
  if (m1 === m2) return `${d1} – ${d2} de ${MESES[m2 - 1]}. de ${a2}`;
  if (a1 === a2) return `${d1} de ${MESES[m1 - 1]}. – ${d2} de ${MESES[m2 - 1]}. de ${a2}`;
  return `${d1} de ${MESES[m1 - 1]}. de ${a1} – ${d2} de ${MESES[m2 - 1]}. de ${a2}`;
}

export const NOMES_DIAS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

/** "Domingo, 8/11". */
export function rotuloDia(semana: string, dia: number): string {
  const [, m, d] = diaDaSemana(semana, dia).split("-").map(Number);
  return `${NOMES_DIAS[dia]}, ${d}/${m}`;
}

/** Quantas semanas listar (?semanas=4, 8, 12… até 52; qualquer outro valor = 1). */
export function quantasSemanas(valor: string | string[] | undefined): number {
  const n = typeof valor === "string" ? Number(valor) : NaN;
  return Number.isInteger(n) && n >= 4 && n <= 52 && n % 4 === 0 ? n : 1;
}
