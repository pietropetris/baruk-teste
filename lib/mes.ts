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

export function formatarDataHora(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: FUSO,
  }).format(new Date(iso));
}
