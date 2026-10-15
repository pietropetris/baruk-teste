export type Designacao = "publicador" | "servo_ministerial" | "anciao";

export const ROTULO_DESIGNACAO: Record<Designacao, string> = {
  publicador: "Publicador",
  servo_ministerial: "Servo ministerial",
  anciao: "Ancião",
};

/** Privilégios administrativos no app (definidos só pelo administrador). */
export type Funcao = "secretario" | "coordenador" | "superintendente_servico";

export const ROTULO_FUNCAO: Record<Funcao, string> = {
  secretario: "Secretário",
  coordenador: "Coordenador",
  superintendente_servico: "Sup. de serviço",
};

/** Condição do publicador no mês do relatório. */
export type TipoServico = "publicador" | "pioneiro_auxiliar" | "pioneiro_regular";

/** Pioneiros relatam horas; os demais apenas marcam participação. */
export function ehPioneiro(tipo: TipoServico | null | undefined): boolean {
  return tipo === "pioneiro_auxiliar" || tipo === "pioneiro_regular";
}

export type Congregacao = {
  /** Número oficial da congregação. */
  id: number;
  nome: string;
};

export type Grupo = {
  id: number;
  nome: string;
  superintendente_id: string | null;
};

/** Pessoa cadastrada na congregação. Pode ou não ter login (usuario_id). */
export type Pessoa = {
  id: string;
  nome: string;
  designacao: Designacao;
  pioneiro_regular: boolean;
  funcoes: Funcao[];
  grupo_id: number | null;
  ativo: boolean;
  congregacao_id: number;
};

export type Relatorio = {
  id: number;
  publicador_id: string;
  mes: string; // "YYYY-MM-01"
  tipo_servico: TipoServico;
  horas: number;
  /** Abono de horas (LDC); só pioneiros. Conta até completar 55 h no mês (lib/abono). */
  horas_abono: number;
  estudos: number;
  participou_ministerio: boolean;
  observacoes: string | null;
  enviado_em: string;
};
