// Designações (migração 025): tipos de parte, seções e regras. Espelha as
// regras de salvar_reuniao e salvar_apoio no banco (que é quem garante);
// aqui servem para a tela mostrar só quem pode cada parte.

export type AreaDesignacoes = "meio_semana" | "fim_semana" | "campo" | "limpeza" | "indicadores";

export type Reuniao = "meio_semana" | "fim_semana";

export type Evento = "normal" | "visita_superintendente" | "assembleia" | "congresso" | "reuniao_especial";

export const ROTULO_EVENTO: Record<Evento, string> = {
  normal: "Semana normal",
  visita_superintendente: "Visita do superintendente de circuito",
  assembleia: "Assembleia",
  congresso: "Congresso",
  reuniao_especial: "Reunião especial",
};

/** Eventos que cancelam as reuniões da semana (a reunião especial não: só muda o horário). */
export const semReuniao = (e: Evento) => e === "assembleia" || e === "congresso";

export type Secao =
  | "abertura"
  | "tesouros"
  | "ministerio"
  | "vida_crista"
  | "encerramento"
  | "publica"
  | "sentinela"
  | "apoio";

export type TipoParte =
  | "presidente"
  | "tesouros"
  | "joias"
  | "leitura"
  | "iniciando_conversas"
  | "cultivando_interesse"
  | "fazendo_discipulos"
  | "explicando_crencas"
  | "discurso"
  | "consideracao"
  | "necessidades_locais"
  | "boletim_cg"
  | "personalizada"
  | "estudo_biblico"
  | "discurso_superintendente"
  | "oracao_final"
  | "discurso_publico"
  | "leitor_sentinela"
  | "indicador"
  | "som"
  | "microfone";

export const ROTULO_PARTE: Record<TipoParte, string> = {
  presidente: "Presidente",
  tesouros: "Tesouros da Palavra de Deus",
  joias: "Joias espirituais",
  leitura: "Leitura da Bíblia",
  iniciando_conversas: "Iniciando conversas",
  cultivando_interesse: "Cultivando o interesse",
  fazendo_discipulos: "Fazendo discípulos",
  explicando_crencas: "Explicando suas crenças",
  discurso: "Discurso",
  consideracao: "Consideração",
  necessidades_locais: "Necessidades locais",
  boletim_cg: "Boletim do Corpo Governante",
  personalizada: "Parte personalizada",
  estudo_biblico: "Estudo Bíblico de Congregação",
  discurso_superintendente: "Discurso do superintendente de circuito",
  oracao_final: "Oração final",
  discurso_publico: "Discurso público",
  leitor_sentinela: "Leitor de A Sentinela",
  indicador: "Indicador",
  som: "Som",
  microfone: "Microfone volante",
};

export const ROTULO_SECAO: Partial<Record<Secao, string>> = {
  tesouros: "Tesouros da Palavra de Deus",
  ministerio: "Faça seu melhor no ministério",
  vida_crista: "Nossa vida cristã",
};

/** Partes do ministério com ajudante. */
export const TIPOS_MINISTERIO: TipoParte[] = [
  "iniciando_conversas",
  "cultivando_interesse",
  "fazendo_discipulos",
  "explicando_crencas",
  "discurso",
];
export const comAjudante = (t: TipoParte) => TIPOS_MINISTERIO.includes(t) && t !== "discurso";

export const TIPOS_VIDA_CRISTA: TipoParte[] = ["consideracao", "necessidades_locais", "boletim_cg", "personalizada"];

export const LIMITES = {
  ministerio: { partes: [3, 5], minutos: [1, 5] },
  vidaCrista: { partes: [2, 4], minutos: [3, 20] },
} as const;

/** Quem pode receber a parte (igual a pessoa_apta no banco). */
export type Regra =
  | "qualquer"
  | "homem"
  | "batizado"
  | "homem_batizado"
  | "dirigente_campo"
  | "servo_anciao"
  | "anciao";

export const ROTULO_REGRA: Record<Regra, string> = {
  qualquer: "irmãos e irmãs",
  homem: "irmãos",
  batizado: "batizados",
  homem_batizado: "irmãos batizados",
  dirigente_campo: "dirigentes de campo",
  servo_anciao: "servos ministeriais e anciãos",
  anciao: "anciãos",
};

export function regraDaParte(reuniao: Reuniao, tipo: TipoParte): Regra {
  if (reuniao === "fim_semana") return "homem_batizado";
  switch (tipo) {
    case "presidente":
    case "tesouros":
    case "joias":
    case "consideracao":
    case "boletim_cg":
    case "personalizada":
    case "estudo_biblico":
      return "servo_anciao";
    case "necessidades_locais":
      return "anciao";
    case "leitura":
    case "discurso":
      return "homem";
    case "oracao_final":
    case "indicador":
      return "homem_batizado";
    case "som":
    case "microfone":
      return "batizado";
    default:
      return "qualquer";
  }
}

/** Ajudante (ministério) ou leitor (estudo). */
export const regraAjudante = (tipo: TipoParte): Regra => (tipo === "estudo_biblico" ? "homem" : "qualquer");

/**
 * Pessoa para as designações (função pessoas_designaveis do banco). homem,
 * batizado e designação só vêm para quem edita alguma área; para os demais,
 * nulos (eles só precisam dos nomes).
 */
export type PessoaDesignavel = {
  id: string;
  nome: string;
  homem: boolean | null;
  batizado: boolean | null;
  designacao: "publicador" | "servo_ministerial" | "anciao" | null;
  ativo: boolean;
  /** Migração 027 (só para quem edita): sexo, família e situação para partes, sem o motivo. */
  sexo: "masculino" | "feminino" | null;
  familia_id: number | null;
  /** false = não habilitado ou repreendido (o motivo não vem). */
  pode_partes: boolean | null;
  /** Idoso ou limitado: recebe poucas partes. */
  limitado: boolean | null;
  /** Migração 034: irmão batizado que dirige saídas de campo (o secretário define na ficha). */
  dirigente_campo: boolean | null;
};

/** Designado e ajudante: mesmo sexo (conhecido) ou mesma família (igual a podem_fazer_par no banco). */
export function podemFazerPar(a: PessoaDesignavel, b: PessoaDesignavel): boolean {
  if (a.sexo && a.sexo === b.sexo) return true;
  return a.familia_id !== null && a.familia_id === b.familia_id;
}

export function apta(p: PessoaDesignavel, regra: Regra): boolean {
  if (!p.ativo || p.pode_partes === false) return false;
  switch (regra) {
    case "qualquer":
      return true;
    case "homem":
      return p.homem === true;
    case "batizado":
      return p.batizado === true;
    case "homem_batizado":
      return p.homem === true && p.batizado === true;
    case "dirigente_campo":
      return p.homem === true && p.batizado === true && p.dirigente_campo !== false;
    case "servo_anciao":
      return p.designacao === "servo_ministerial" || p.designacao === "anciao";
    case "anciao":
      return p.designacao === "anciao";
  }
}

/** Uma parte como vem do banco (partes_reuniao). */
export type Parte = {
  id?: number;
  reuniao: Reuniao;
  secao: Secao;
  ordem: number;
  tipo: TipoParte;
  tema: string | null;
  minutos: number | null;
  designado_id: string | null;
  ajudante_id: string | null;
  nome_externo: string | null;
};
