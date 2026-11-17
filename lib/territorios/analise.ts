import { feriadoNacional } from "./feriados";

// Análise de territórios (migração 048): tipos e contas puras sobre as atividades
// (cada quadra ou território dado como feito, com as casas feitas e pendentes naquela hora).

/** Linha de analise_atividades. */
export type AtividadeBruta = {
  atividade_id: string;
  territorio_id: string;
  territorio_numero: string;
  territorio_nome: string | null;
  divisao_id: string | null;
  divisao_nome: string | null;
  divisao_ordem: number | null;
  territorio_inteiro: boolean;
  dirigente_nome: string | null;
  /** Dia local (Brasília), "AAAA-MM-DD". */
  data_local: string;
  /** "HH:MM:SS". */
  hora_local: string;
  /** 1 = segunda … 7 = domingo. */
  dia_semana: number;
  casas_total: number;
  casas_feitas: number;
  casas_nao_encontradas: number;
  casas_pendentes: number;
  /** Cobertura informada pela administração dos territórios, sem saída de campo (migração 049). */
  manual: boolean;
  /** Quem informou, quando manual. */
  informado_por: string | null;
};

export type Periodo = "manha" | "tarde" | "noite";
export const PERIODOS: Periodo[] = ["manha", "tarde", "noite"];
export const ROTULO_PERIODO: Record<Periodo, string> = { manha: "Manhã", tarde: "Tarde", noite: "Noite" };
/** Faixas: manhã até 11h59, tarde de 12h às 17h59, noite a partir das 18h. */
export const FAIXA_PERIODO: Record<Periodo, string> = { manha: "até 12h", tarde: "12h às 18h", noite: "após 18h" };

export const DIAS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
export const DIAS_CURTOS = ["", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export function periodoDaHora(hora: string): Periodo {
  const h = Number(hora.slice(0, 2));
  return h < 12 ? "manha" : h < 18 ? "tarde" : "noite";
}

export type Atividade = AtividadeBruta & {
  periodo: Periodo;
  feriado: string | null;
};

export function enriquecer(linhas: AtividadeBruta[]): Atividade[] {
  return linhas.map((l) => ({ ...l, periodo: periodoDaHora(l.hora_local), feriado: feriadoNacional(l.data_local) }));
}

export type Totais = { atividades: number; total: number; feitas: number; naoEncontradas: number; pendentes: number };

export function somarAtividades(lista: Atividade[]): Totais {
  const t: Totais = { atividades: lista.length, total: 0, feitas: 0, naoEncontradas: 0, pendentes: 0 };
  for (const a of lista) {
    t.total += a.casas_total;
    t.feitas += a.casas_feitas;
    t.naoEncontradas += a.casas_nao_encontradas;
    t.pendentes += a.casas_pendentes;
  }
  return t;
}

/** Percentual inteiro (0 se não há total). */
export const percentual = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

/** "Quadra 1", "Território 3" … */
export function rotuloAtividade(a: Atividade): string {
  return a.territorio_inteiro || !a.divisao_nome ? `Território ${a.territorio_numero}` : a.divisao_nome;
}

/** Um registro de campo: as quadras dadas como feitas na mesma saída (mesmo dia, hora, dirigente e território). */
export type Registro = {
  chave: string;
  territorioNumero: string;
  territorioNome: string | null;
  data: string;
  hora: string;
  dirigente: string | null;
  /** Cobertura informada pela administração (sem saída) e quem informou. */
  manual: boolean;
  informadoPor: string | null;
  periodo: Periodo;
  diaSemana: number;
  feriado: string | null;
  atividades: Atividade[];
};

export function agruparRegistros(lista: Atividade[]): Registro[] {
  const mapa = new Map<string, Registro>();
  for (const a of lista) {
    const chave = `${a.territorio_id}|${a.data_local}|${a.hora_local}|${a.dirigente_nome ?? ""}`;
    const existente = mapa.get(chave);
    if (existente) existente.atividades.push(a);
    else {
      mapa.set(chave, {
        chave,
        territorioNumero: a.territorio_numero,
        territorioNome: a.territorio_nome,
        data: a.data_local,
        hora: a.hora_local.slice(0, 5),
        dirigente: a.dirigente_nome,
        manual: a.manual,
        informadoPor: a.informado_por,
        periodo: a.periodo,
        diaSemana: a.dia_semana,
        feriado: a.feriado,
        atividades: [a],
      });
    }
  }
  const registros = [...mapa.values()];
  for (const r of registros) r.atividades.sort((x, y) => (x.divisao_ordem ?? 0) - (y.divisao_ordem ?? 0));
  return registros.sort((a, b) => (a.data + a.hora < b.data + b.hora ? 1 : -1));
}

/** "Quadras 1 e 2", "Quadra 3", "Território 4". */
export function descreverQuadras(r: Registro): string {
  const nomes = r.atividades.map(rotuloAtividade);
  if (nomes.length === 1) return nomes[0];
  const todasQuadras = nomes.every((n) => /^(Quadra|Parte)\s+/i.test(n));
  if (todasQuadras) {
    const numeros = nomes.map((n) => n.replace(/^(Quadra|Parte)\s+/i, ""));
    const prefixo = /^Parte/i.test(nomes[0]) ? "Partes" : "Quadras";
    return `${prefixo} ${numeros.slice(0, -1).join(", ")} e ${numeros[numeros.length - 1]}`;
  }
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** "dd/mm/aaaa". */
export const dataBR = (iso: string) => iso.split("-").reverse().join("/");

export type Celula = {
  dia: number;
  periodo: Periodo;
  atividades: number;
  feitas: number;
  naoEncontradas: number;
  pendentes: number;
  total: number;
};

/** Dia da semana × período: atividades e casas. */
export function porDiaPeriodo(lista: Atividade[]): Celula[] {
  const celulas: Celula[] = [];
  for (let dia = 1; dia <= 7; dia++) {
    for (const periodo of PERIODOS) {
      const t = somarAtividades(lista.filter((a) => a.dia_semana === dia && a.periodo === periodo));
      celulas.push({
        dia,
        periodo,
        atividades: t.atividades,
        feitas: t.feitas,
        naoEncontradas: t.naoEncontradas,
        pendentes: t.pendentes,
        total: t.total,
      });
    }
  }
  return celulas;
}

/** Feriado × dia comum: médias de casas feitas por atividade. */
export function feriadoContraComum(lista: Atividade[]) {
  const f = somarAtividades(lista.filter((a) => a.feriado));
  const c = somarAtividades(lista.filter((a) => !a.feriado));
  return {
    feriado: { ...f, mediaFeitas: f.atividades ? f.feitas / f.atividades : 0 },
    comum: { ...c, mediaFeitas: c.atividades ? c.feitas / c.atividades : 0 },
  };
}
