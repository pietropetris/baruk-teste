// Abono de horas (LDC): horas que o pioneiro "não precisa fazer" por
// participar de outras atividades (ex.: construção de Salões do Reino).
// Registradas à parte, contam no total só até completar 55 horas no mês.
// O limite restringe apenas o abono: horas de campo acima de 55 contam todas.

/** Limite mensal (campo + abono) até o qual o abono é contado. */
export const LIMITE_MENSAL_COM_ABONO = 55;

/** Quanto do abono entra na contagem: 40 de campo + 20 de abono → 15. */
export function abonoContado(horas: number, abono: number): number {
  return Math.min(abono, Math.max(0, LIMITE_MENSAL_COM_ABONO - horas));
}

/** Horas que contam no mês: 40 de campo + 20 de abono → 55. */
export function horasContadas(horas: number, abono: number): number {
  return horas + abonoContado(horas, abono);
}

/** Texto de apoio (dica ao passar o mouse) com o detalhamento do mês. */
export function detalheAbono(horas: number, abono: number): string | undefined {
  if (abono <= 0) return undefined;
  const contado = abonoContado(horas, abono);
  const descartado = abono - contado;
  const base = `${horas} h de campo + ${abono} h de abono (LDC)`;
  return descartado > 0
    ? `${base}. ${descartado} h de abono além do limite de ${LIMITE_MENSAL_COM_ABONO} h não entram na soma.`
    : base;
}
