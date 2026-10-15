import { mesValido } from "@/lib/mes";
import {
  ehPioneiro,
  TIPOS_SERVICO,
  type Designacao,
  type Esperanca,
  type ServicoIntegral,
  type Sexo,
  type TipoServico,
} from "@/lib/types";

// Estrutura comum da importação: os leitores de JSON e de CSV convertem o
// arquivo para ela, já validada e com as regras do app aplicadas. A prévia e a
// gravação (RPC importar_registros) partem daqui.

export type RelatorioImportado = {
  /** "YYYY-MM" */
  mes: string;
  tipo_servico: TipoServico;
  horas: number;
  horas_abono: number;
  estudos: number;
  participou_ministerio: boolean;
  observacoes: string | null;
  enviado_em: string | null;
};

export type CadastroImportado = {
  designacao: Designacao;
  servico_integral: ServicoIntegral | null;
  sexo: Sexo | null;
  esperanca: Esperanca;
  data_nascimento: string | null; // "YYYY-MM-DD"
  data_batismo: string | null;
};

export type PessoaImportada = {
  /** id da pessoa na instalação de origem (casa direto se for a mesma). */
  id_origem: string | null;
  nome: string;
  /** Só no JSON; o CSV não traz o cadastro. */
  cadastro: CadastroImportado | null;
  relatorios: RelatorioImportado[];
  /** Observações do secretário. */
  observacoes: { mes: string; texto: string }[];
};

export type ArquivoImportado = {
  formato: "json" | "csv";
  /** Congregação de origem (JSON). */
  origem: string | null;
  pessoas: PessoaImportada[];
  /** Ajustes feitos na leitura (ex.: horas de publicador convertidas). */
  avisos: string[];
};

/** Resultado de um leitor: o arquivo ou a lista de erros que o impedem. */
export type Leitura = { ok: true; arquivo: ArquivoImportado } | { ok: false; erros: string[] };

export const MAX_ERROS = 20;
export const LIMITE_OBSERVACAO = 1000;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "12/03/1980" ou "1980-03-12" → "1980-03-12"; inválida → null. */
export function lerData(valor: unknown): string | null | undefined {
  if (valor === null || valor === undefined || valor === "") return null;
  if (typeof valor !== "string") return undefined;
  const texto = valor.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  let iso: string | null = null;
  if (m) iso = `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto);
  if (m) iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (!iso) return undefined;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : undefined;
}

/** Nome para comparação: sem acentos, minúsculo, espaços simples. */
export function chaveNome(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

type DadosMes = {
  mes: unknown;
  tipo: unknown;
  horas: unknown;
  abono: unknown;
  estudos: unknown;
  participou: unknown;
  observacoes: unknown;
  enviado_em?: unknown;
};

function inteiroEntre(valor: unknown, max: number): number | null {
  if (valor === null || valor === undefined || valor === "") return 0;
  const n = typeof valor === "number" ? valor : /^\s*\d+\s*$/.test(String(valor)) ? Number(valor) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

/** Contadores de ajustes, para os avisos da leitura. */
export type Ajustes = { horasPublicador: number; abonoNaoPR: number; observacoesCortadas: number };

export const novosAjustes = (): Ajustes => ({ horasPublicador: 0, abonoNaoPR: 0, observacoesCortadas: 0 });

export function avisosDosAjustes(a: Ajustes): string[] {
  const avisos: string[] = [];
  if (a.horasPublicador > 0) {
    avisos.push(
      `${a.horasPublicador} ${a.horasPublicador === 1 ? "mês" : "meses"} de publicador com horas (antes de nov/2023): as horas não são registradas; o mês conta como "Participou".`,
    );
  }
  if (a.abonoNaoPR > 0) {
    avisos.push(
      `${a.abonoNaoPR} ${a.abonoNaoPR === 1 ? "mês" : "meses"} com horas LDC fora de pioneiro regular: o abono foi ignorado.`,
    );
  }
  if (a.observacoesCortadas > 0) {
    avisos.push(`${a.observacoesCortadas} observação(ões) do secretário cortada(s) em ${LIMITE_OBSERVACAO} caracteres.`);
  }
  return avisos;
}

/**
 * Valida e normaliza um mês com as regras do app: só pioneiros têm horas
 * (publicador com horas, como antes de nov/2023, vira "Participou"); abono só
 * de pioneiro regular; pioneiro participou se teve horas. Devolve o relatório
 * ou a mensagem de erro.
 */
export function normalizarRelatorio(
  d: DadosMes,
  mesLimite: string,
  ajustes: Ajustes,
): RelatorioImportado | string {
  const mes = String(d.mes ?? "");
  if (!mesValido(mes)) return "mês inválido";
  if (mes > mesLimite) return "mês futuro";

  const tipo = d.tipo as TipoServico;
  if (!TIPOS_SERVICO.includes(tipo)) return "tipo de serviço inválido";

  const horasLidas = inteiroEntre(d.horas, 744);
  if (horasLidas === null) return "horas devem ser um número inteiro entre 0 e 744";
  const abonoLido = inteiroEntre(d.abono, 744);
  if (abonoLido === null) return "horas LDC devem ser um número inteiro entre 0 e 744";
  const estudos = inteiroEntre(d.estudos, 999);
  if (estudos === null) return "estudos devem ser um número inteiro entre 0 e 999";

  let horas = 0;
  let participou: boolean;
  if (ehPioneiro(tipo)) {
    horas = horasLidas;
    participou = horas > 0 || d.participou === true;
  } else {
    if (horasLidas > 0) ajustes.horasPublicador++;
    participou = d.participou === true || horasLidas > 0;
  }

  let abono = 0;
  if (abonoLido > 0) {
    if (tipo === "pioneiro_regular") abono = abonoLido;
    else ajustes.abonoNaoPR++;
  }

  const obs = typeof d.observacoes === "string" ? d.observacoes.trim() : "";
  const enviado = typeof d.enviado_em === "string" && !Number.isNaN(Date.parse(d.enviado_em)) ? d.enviado_em : null;

  return {
    mes,
    tipo_servico: tipo,
    horas,
    horas_abono: abono,
    estudos,
    participou_ministerio: participou,
    observacoes: obs || null,
    enviado_em: enviado,
  };
}

/** Observação do secretário: corta no limite do banco. */
export function normalizarObservacao(texto: string, ajustes: Ajustes): string {
  const t = texto.trim();
  if (t.length <= LIMITE_OBSERVACAO) return t;
  ajustes.observacoesCortadas++;
  return t.slice(0, LIMITE_OBSERVACAO);
}
