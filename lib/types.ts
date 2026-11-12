export type Designacao = "publicador" | "servo_ministerial" | "anciao";

export const ROTULO_DESIGNACAO: Record<Designacao, string> = {
  publicador: "Publicador",
  servo_ministerial: "Servo ministerial",
  anciao: "Ancião",
};

/**
 * Privilégios administrativos no app: o coordenador é definido pelo
 * administrador da instalação; secretário e SS, pelo coordenador (Administração).
 */
export type Funcao = "secretario" | "coordenador" | "superintendente_servico";

export const ROTULO_FUNCAO: Record<Funcao, string> = {
  secretario: "Secretário",
  coordenador: "Coordenador",
  superintendente_servico: "Sup. de serviço",
};

/**
 * Funções de servo (migração 022, tabela servos_designados): uma pessoa por
 * congregação, ancião ou servo ministerial. Ficam fora de `funcoes`.
 */
export type FuncaoServo =
  | "servo_contas"
  | "servo_publicacoes"
  | "admin_conta_bancaria"
  | "servo_territorios"
  | "contato_manutencao";

export const ROTULO_FUNCAO_SERVO: Record<FuncaoServo, string> = {
  servo_contas: "Servo de contas",
  servo_publicacoes: "Servo de publicações",
  admin_conta_bancaria: "Administrador da conta bancária",
  servo_territorios: "Servo de territórios",
  contato_manutencao: "Contato de Manutenção",
};

/** Condição do publicador no mês do relatório. */
export type TipoServico =
  | "publicador"
  | "pioneiro_auxiliar"
  | "pioneiro_regular"
  | "pioneiro_especial"
  | "missionario_campo";

/** Ordem das opções nos formulários (especial e missionário por último). */
export const TIPOS_SERVICO: TipoServico[] = [
  "publicador",
  "pioneiro_auxiliar",
  "pioneiro_regular",
  "pioneiro_especial",
  "missionario_campo",
];

export const ROTULO_SERVICO: Record<TipoServico, string> = {
  publicador: "Publicador",
  pioneiro_auxiliar: "Pioneiro auxiliar",
  pioneiro_regular: "Pioneiro regular",
  pioneiro_especial: "Pioneiro especial",
  missionario_campo: "Missionário em campo",
};

/**
 * Seções do modo "Por categoria". PE e MC só aparecem quando há alguém neles
 * (são raros); as demais sempre aparecem, mesmo vazias.
 */
export const CATEGORIAS_SERVICO: { tipo: TipoServico; titulo: string; sempre: boolean }[] = [
  { tipo: "pioneiro_regular", titulo: "Pioneiros regulares", sempre: true },
  { tipo: "pioneiro_auxiliar", titulo: "Pioneiros auxiliares", sempre: true },
  { tipo: "publicador", titulo: "Publicadores", sempre: true },
  { tipo: "pioneiro_especial", titulo: "Pioneiros especiais", sempre: false },
  { tipo: "missionario_campo", titulo: "Missionários em campo", sempre: false },
];

/** Siglas exibidas ao lado dos nomes. */
export const SIGLA_SERVICO: Partial<Record<TipoServico, string>> = {
  pioneiro_auxiliar: "PA",
  pioneiro_regular: "PR",
  pioneiro_especial: "PE",
  missionario_campo: "MC",
};

/** Relatam horas (pioneiros e missionários em campo); os demais marcam participação. */
export function ehPioneiro(tipo: TipoServico | null | undefined): boolean {
  return tipo !== undefined && tipo !== null && tipo !== "publicador";
}

/** Serviço de tempo integral do cadastro (permanente), se houver. */
export type ServicoIntegral = "pioneiro_regular" | "pioneiro_especial" | "missionario_campo";

export function servicoIntegral(p: {
  pioneiro_regular: boolean;
  pioneiro_especial?: boolean;
  missionario_campo?: boolean;
}): ServicoIntegral | null {
  if (p.pioneiro_regular) return "pioneiro_regular";
  if (p.pioneiro_especial) return "pioneiro_especial";
  if (p.missionario_campo) return "missionario_campo";
  return null;
}

export type Sexo = "masculino" | "feminino";
export type Esperanca = "outras_ovelhas" | "ungido";

export const ROTULO_SEXO: Record<Sexo, string> = { masculino: "Homem", feminino: "Mulher" };
export const ROTULO_ESPERANCA: Record<Esperanca, string> = {
  outras_ovelhas: "Outras ovelhas",
  ungido: "Ungido",
};

/** Dados do cabeçalho do S-21. Editados só pelo secretário. */
export type DadosS21 = {
  sexo: Sexo | null;
  esperanca: Esperanca;
  data_nascimento: string | null; // "YYYY-MM-DD"
  data_batismo: string | null;
};

export type Congregacao = {
  /** Número oficial da congregação. */
  id: number;
  nome: string;
};

/** Situação do login de uma pessoa (lib/acesso.ts). */
export type EstadoAcesso =
  | { tipo: "sem-acesso" }
  | { tipo: "convite-pendente"; email: string; convidadoEm: string | null }
  | { tipo: "ativo"; email: string; ultimoAcesso: string | null };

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
  pioneiro_especial: boolean;
  missionario_campo: boolean;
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

/** Telefone, endereço e contato de emergência (só o secretário lê e edita). */
export type Contato = {
  telefone: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  /** Última alteração do endereço (preenchida pelo banco). */
  endereco_atualizado_em: string | null;
  emergencia_nome: string | null;
  emergencia_telefone: string | null;
  emergencia_parentesco: string | null;
  emergencia_testemunha: boolean;
};

export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;
