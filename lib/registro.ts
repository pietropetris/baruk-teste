import { horasContadas } from "@/lib/abono";
import { mesesDoAnoDeServico, ultimoMesFechado } from "@/lib/mes";
import type { TipoServico } from "@/lib/types";

/** Requisito anual de horas do pioneiro regular. */
export const REQUISITO_PIONEIRO_REGULAR = 600;

export type ResumoPioneiro = {
  /** Horas que contam (campo + abono até 55 h/mês) nos meses relatados como PR. */
  totalHoras: number;
  /** Meses relatados como pioneiro regular. */
  mesesRelatados: number;
  /** Média por mês relatado (null se nenhum mês). */
  mediaMensal: number | null;
  /** Horas que faltam para o requisito (0 se já cumprido). */
  faltam: number;
  /**
   * Meses que ainda podem ser relatados: sem relatório e a partir do último
   * mês fechado (o publicador ainda pode enviá-lo) até agosto.
   */
  mesesRestantes: number;
  /** Média por mês necessária nos meses restantes (null se não restam meses). */
  mediaNecessaria: number | null;
};

/**
 * Resumo anual do pioneiro regular. Conta só os meses relatados como PR
 * (meses como publicador ou PA, antes de iniciar o serviço, não entram) e
 * inclui o abono (LDC) dentro do limite mensal.
 */
export function resumoPioneiro(
  inicioAno: number,
  relatorios: { mes: string; tipo_servico: TipoServico; horas: number; horas_abono: number }[],
): ResumoPioneiro {
  const meses = mesesDoAnoDeServico(inicioAno);
  const doAno = relatorios.filter((r) => meses.includes(r.mes.slice(0, 7)));
  const comoPR = doAno.filter((r) => r.tipo_servico === "pioneiro_regular");

  const totalHoras = comoPR.reduce((acc, r) => acc + horasContadas(r.horas, r.horas_abono), 0);
  const mesesRelatados = comoPR.length;
  const faltam = Math.max(0, REQUISITO_PIONEIRO_REGULAR - totalHoras);

  const relatados = new Set(doAno.map((r) => r.mes.slice(0, 7)));
  const aPartirDe = ultimoMesFechado();
  const mesesRestantes = meses.filter((m) => m >= aPartirDe && !relatados.has(m)).length;

  return {
    totalHoras,
    mesesRelatados,
    mediaMensal: mesesRelatados > 0 ? totalHoras / mesesRelatados : null,
    faltam,
    mesesRestantes,
    mediaNecessaria: mesesRestantes > 0 ? faltam / mesesRestantes : null,
  };
}
