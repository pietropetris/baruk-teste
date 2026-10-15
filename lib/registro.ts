import { horasContadas } from "@/lib/abono";
import { anoDeServico, deslocarMes, mesesDoAnoDeServico, ultimoMesFechado } from "@/lib/mes";
import type { ServicoIntegral, TipoServico } from "@/lib/types";

/** Requisito anual de horas do pioneiro regular. */
export const REQUISITO_PIONEIRO_REGULAR = 600;

/** Janela da coluna "Participações": os últimos 6 meses fechados. */
export const MESES_PARTICIPACAO = 6;

/** Sem participação nos últimos 7 meses fechados, o publicador fica inativo. */
export const MESES_PARA_INATIVO = 7;

export type RelatorioMetricas = {
  mes: string;
  tipo_servico: TipoServico;
  horas: number;
  horas_abono: number;
  estudos: number;
  participou_ministerio: boolean;
};

export type MetricasPessoa = {
  /** Meses com participação nos últimos 6 fechados (null para pioneiro regular). */
  participacoes: number | null;
  /** Sem participação nos últimos 7 meses fechados (nunca para pioneiro regular). */
  inativo: boolean;
  /** Horas do ano de serviço com abono (só pioneiro regular). */
  horasTotais: number | null;
  /** Média de horas por mês relatado como PR no ano de serviço (só PR). */
  mediaHoras: number | null;
  /** Média de estudos por relatório no ano de serviço (todos). */
  mediaEstudos: number | null;
};

/** Os N meses fechados mais recentes, do mais antigo ao mais recente. */
function ultimosMesesFechados(n: number): string[] {
  const ultimo = ultimoMesFechado();
  return Array.from({ length: n }, (_, i) => deslocarMes(ultimo, i - n + 1));
}

/**
 * Métricas resumidas da lista de Registros de Publicador.
 * Participação = mês relatado com "participou" (inclui PA com horas).
 * "Inativo" é calculado, não altera o cadastro: some ao voltar a relatar.
 * Quem tem cadastro mais recente que a janela de 7 meses não fica inativo.
 */
export function metricasDaPessoa({
  servicoIntegral,
  mesCadastro,
  anoAtual,
  relatorios,
}: {
  /** Serviço de tempo integral do cadastro (PR, especial ou missionário). */
  servicoIntegral: ServicoIntegral | null;
  /** Mês do cadastro ("YYYY-MM"). */
  mesCadastro: string;
  /** Início do ano de serviço atual. */
  anoAtual: number;
  relatorios: RelatorioMetricas[];
}): MetricasPessoa {
  const participou = new Set(
    relatorios.filter((r) => r.participou_ministerio).map((r) => r.mes.slice(0, 7)),
  );

  const doAno = relatorios.filter((r) => anoDeServico(r.mes.slice(0, 7)) === anoAtual);
  const mediaEstudos =
    doAno.length > 0 ? doAno.reduce((acc, r) => acc + r.estudos, 0) / doAno.length : null;

  // Pioneiro especial e missionário em campo: tempo integral, sem participações
  // nem inativo; a meta de 600 horas é só do pioneiro regular.
  if (servicoIntegral === "pioneiro_especial" || servicoIntegral === "missionario_campo") {
    return { participacoes: null, inativo: false, horasTotais: null, mediaHoras: null, mediaEstudos };
  }

  if (servicoIntegral === "pioneiro_regular") {
    const resumo = resumoPioneiro(anoAtual, relatorios);
    return {
      participacoes: null,
      inativo: false,
      horasTotais: resumo.totalHoras,
      mediaHoras: resumo.mediaMensal,
      mediaEstudos,
    };
  }

  const janelaInativo = ultimosMesesFechados(MESES_PARA_INATIVO);
  const historicoSuficiente = mesCadastro <= janelaInativo[0];

  return {
    participacoes: ultimosMesesFechados(MESES_PARTICIPACAO).filter((m) => participou.has(m)).length,
    inativo: historicoSuficiente && !janelaInativo.some((m) => participou.has(m)),
    horasTotais: null,
    mediaHoras: null,
    mediaEstudos,
  };
}

/** Primeiro mês necessário para calcular as métricas (ano de serviço ou janela de inativo). */
export function inicioJanelaMetricas(anoAtual: number): string {
  const inicioAno = `${anoAtual}-09`;
  const inicioInativo = ultimosMesesFechados(MESES_PARA_INATIVO)[0];
  return inicioAno < inicioInativo ? inicioAno : inicioInativo;
}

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
