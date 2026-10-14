export type Designacao = "publicador" | "servo_ministerial" | "anciao";

/** Privilégios administrativos no app. */
export type Funcao = "secretario";

/** Condição do publicador no mês do relatório. */
export type TipoServico = "publicador" | "pioneiro_auxiliar" | "pioneiro_regular";

/** Pioneiros relatam horas; os demais apenas marcam participação. */
export function ehPioneiro(tipo: TipoServico | null | undefined): boolean {
  return tipo === "pioneiro_auxiliar" || tipo === "pioneiro_regular";
}

export type Grupo = {
  id: number;
  nome: string;
  superintendente_id: string | null;
};

export type Perfil = {
  id: string;
  nome: string;
  designacao: Designacao;
  pioneiro_regular: boolean;
  funcoes: Funcao[];
  grupo_id: number | null;
  ativo: boolean;
};

export type Relatorio = {
  id: number;
  publicador_id: string;
  mes: string; // "YYYY-MM-01"
  tipo_servico: TipoServico;
  horas: number;
  estudos: number;
  participou_ministerio: boolean;
  observacoes: string | null;
  enviado_em: string;
};
