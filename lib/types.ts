export type Papel =
  | "publicador"
  | "servo_ministerial"
  | "anciao"
  | "pioneiro_auxiliar"
  | "pioneiro_regular"
  | "secretario";

/** Pioneiros relatam horas; os demais apenas marcam participação. */
export function ehPioneiro(papel: Papel | null | undefined): boolean {
  return papel === "pioneiro_auxiliar" || papel === "pioneiro_regular";
}

export type Grupo = {
  id: number;
  nome: string;
};

export type Perfil = {
  id: string;
  nome: string;
  papel: Papel;
  grupo_id: number | null;
  ativo: boolean;
};

export type Relatorio = {
  id: number;
  publicador_id: string;
  mes: string; // "YYYY-MM-01"
  horas: number;
  estudos: number;
  participou_ministerio: boolean;
  observacoes: string | null;
  enviado_em: string;
};
