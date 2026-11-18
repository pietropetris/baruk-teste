import { deslocarMes, rotuloMes } from "@/lib/mes";
import type { Funcao, FuncaoServo } from "@/lib/types";

// Lembretes das funções: das contas (migração 022: depósito semanal dos
// donativos, fechamento mensal e auditoria trimestral) e das publicações
// (migração 023: inventário mensal). Comum à tela (área Lembretes), às
// Server Actions e ao envio (lembretes-funcoes.ts). Sem nada de servidor.
//
// As contas de horário usam o "relógio": milissegundos em que os campos UTC
// da data são a hora de Brasília (relogio()), para somar dias e horas sem
// pensar em fuso.

export type TipoLembrete =
  | "deposito"
  | "fechamento"
  | "auditoria"
  | "inventario"
  | "pedido_mensal"
  | "pedido_anual"
  | "arquivo";
export type Insistencia = "baixa" | "media" | "alta";
export type Horario = { dia: number; hora: number };

export type ConfigLembrete = {
  ativo: boolean;
  /** Horário principal. */
  dia: number;
  hora: number;
  /** Repetições ("Adicionar repetições de lembrete"), até MAX_EXTRAS. */
  extras: Horario[];
  /** "Continuar me lembrando até…" */
  insistir: boolean;
  insistencia: Insistencia;
  /** Mês dos lembretes anuais (pedido anual; o arquivo é sempre janeiro); nulo nos demais. */
  mes: number | null;
};

/** "completo": com repetições e insistência; "simples": um aviso só (coordenador no fechamento). */
export type Papel = "completo" | "simples";

export type DefinicaoLembrete = {
  tipo: TipoLembrete;
  rotulo: string;
  frequencia: string;
  descricao: string;
  padrao: Horario;
  /** Função de servo responsável (vale desde a designação dela); nulo se a responsável é uma função do app. */
  responsavel: FuncaoServo | null;
  /** Quem já recebe o lembrete ligado (os outros ligam se quiserem). */
  ligadoPara: { servos: FuncaoServo[]; funcoes: Funcao[] };
  /** Assunto do grupo na aba Funções. */
  assunto: string;
  /** Lembrete anual: tem mês (ver MES_ARQUIVO e MES_PADRAO_PEDIDO_ANUAL). */
  anual?: boolean;
  /** Texto do botão de resposta na tela e no aviso. */
  feito: string;
  feitoCurto: string;
  /** "Continuar me lembrando até …" */
  ate: string;
  /** Mensagem depois da resposta (ex.: "Depósito marcado como feito"). */
  concluido: string;
};

export const LEMBRETES: DefinicaoLembrete[] = [
  {
    tipo: "deposito",
    rotulo: "Depósito de donativos",
    frequencia: "Semanal",
    descricao: "Toda semana, no dia e horário que você escolher.",
    padrao: { dia: 1, hora: 9 },
    responsavel: "servo_contas",
    ligadoPara: { servos: ["servo_contas"], funcoes: [] },
    assunto: "Contas",
    feito: "Já depositei",
    feitoCurto: "Já depositei",
    ate: "depositar",
    concluido: "Depósito marcado como feito",
  },
  {
    tipo: "fechamento",
    rotulo: "Fechamento de contas",
    frequencia: "Mensal",
    descricao: "Fechamento do mês que terminou. Padrão: dia 1.",
    padrao: { dia: 1, hora: 18 },
    responsavel: "servo_contas",
    ligadoPara: { servos: ["servo_contas"], funcoes: [] },
    assunto: "Contas",
    feito: "Já fechei as contas",
    feitoCurto: "Já fechei",
    ate: "fechar as contas",
    concluido: "Fechamento marcado como feito",
  },
  {
    tipo: "auditoria",
    rotulo: "Auditoria trimestral",
    frequencia: "Trimestral",
    descricao:
      "Dia 5 de setembro, dezembro, março e junho: os arquivos dos três meses anteriores estão prontos?",
    padrao: { dia: 5, hora: 18 },
    responsavel: "servo_contas",
    ligadoPara: { servos: ["servo_contas"], funcoes: [] },
    assunto: "Contas",
    feito: "Os arquivos estão prontos",
    feitoCurto: "Estão prontos",
    ate: "os arquivos estarem prontos",
    concluido: "Arquivos marcados como prontos",
  },
  {
    tipo: "inventario",
    rotulo: "Inventário de publicações",
    frequencia: "Mensal",
    descricao: "Envio do inventário do mês que terminou. Padrão: dia 1.",
    padrao: { dia: 1, hora: 18 },
    responsavel: "servo_publicacoes",
    ligadoPara: { servos: ["servo_publicacoes"], funcoes: [] },
    assunto: "Publicações",
    feito: "Já enviei o inventário",
    feitoCurto: "Já enviei",
    ate: "enviar o inventário",
    concluido: "Inventário marcado como enviado",
  },
  {
    tipo: "pedido_mensal",
    rotulo: "Pedido mensal de publicações",
    frequencia: "Mensal",
    descricao: "Pedido de publicações do mês, para o servo de publicações e o superintendente de serviço. Padrão: dia 10.",
    padrao: { dia: 10, hora: 18 },
    responsavel: "servo_publicacoes",
    ligadoPara: { servos: ["servo_publicacoes"], funcoes: ["superintendente_servico"] },
    assunto: "Publicações",
    feito: "Já fiz o pedido",
    feitoCurto: "Já fiz o pedido",
    ate: "fazer o pedido",
    concluido: "Pedido mensal marcado como feito",
  },
  {
    tipo: "pedido_anual",
    rotulo: "Pedido anual de publicações",
    frequencia: "Anual",
    descricao: "Pedido anual de publicações, uma vez por ano, para o servo de publicações e o superintendente de serviço. Padrão: 1º de setembro (escolha o mês).",
    padrao: { dia: 1, hora: 18 },
    responsavel: "servo_publicacoes",
    ligadoPara: { servos: ["servo_publicacoes"], funcoes: ["superintendente_servico"] },
    assunto: "Publicações",
    anual: true,
    feito: "Já fiz o pedido",
    feitoCurto: "Já fiz o pedido",
    ate: "fazer o pedido",
    concluido: "Pedido anual marcado como feito",
  },
  {
    tipo: "arquivo",
    rotulo: "Conferência do arquivo da congregação",
    frequencia: "Anual",
    descricao: "Todo janeiro: conferir o arquivo da congregação. Padrão: dia 5.",
    padrao: { dia: 5, hora: 18 },
    responsavel: null,
    ligadoPara: { servos: [], funcoes: ["secretario"] },
    assunto: "Secretaria",
    anual: true,
    feito: "Já conferi o arquivo",
    feitoCurto: "Já conferi",
    ate: "conferir o arquivo",
    concluido: "Arquivo marcado como conferido",
  },
];

/** Meses fixos e padrões dos lembretes anuais. */
export const MES_ARQUIVO = 1;
export const MES_PADRAO_PEDIDO_ANUAL = 9;

export const definicaoLembrete = (tipo: TipoLembrete) => LEMBRETES.find((l) => l.tipo === tipo)!;

/** Onde a pessoa vê (e responde) os lembretes das funções: aba Funções da área Lembretes. */
export const CAMINHO_LEMBRETES_FUNCAO = "/lembretes/funcoes";

export const MAX_EXTRAS = 10;
export const HORAS_LEMBRETE = Array.from({ length: 16 }, (_, i) => 7 + i); // 7h a 22h
export const INTERVALO_HORAS: Record<Insistencia, number> = { baixa: 12, media: 6, alta: 3 };
export const ROTULO_INSISTENCIA: Record<Insistencia, string> = {
  baixa: "Baixa (a cada 12 horas)",
  media: "Média (a cada 6 horas)",
  alta: "Alta (a cada 3 horas)",
};
/** Repetições da insistência não saem das 21h às 8h (Brasília). */
export const SILENCIO_INICIO = 21;
export const SILENCIO_FIM = 8;

const DIAS_SEMANA = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

/** Dias que cada lembrete aceita (espelha lembrete_dia_valido, migração 023). */
export function diasDoLembrete(tipo: TipoLembrete, principal: boolean): number[] {
  if (tipo === "deposito") return [1, 2, 3, 4, 5, 6, 0];
  if (tipo === "fechamento" || tipo === "inventario") return [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  if (tipo === "pedido_mensal" || tipo === "pedido_anual" || tipo === "arquivo") {
    return Array.from({ length: 28 }, (_, i) => i + 1);
  }
  return principal ? [5] : Array.from({ length: 15 }, (_, i) => i + 1);
}

export function rotuloDia(tipo: TipoLembrete, dia: number): string {
  if (tipo === "deposito") return DIAS_SEMANA[dia] ?? "?";
  if (dia < 0) return dia === -1 ? "Último dia do mês" : `${-dia} dias antes do dia 1`;
  return `Dia ${dia}`;
}

/** Quem pode ter cada lembrete (espelha papel_lembrete, migração 023). */
export function papelLembrete(tipo: TipoLembrete, funcoes: Funcao[], servos: FuncaoServo[]): Papel | null {
  if (tipo === "deposito") return servos.includes("servo_contas") ? "completo" : null;
  if (tipo === "inventario") return servos.includes("servo_publicacoes") ? "completo" : null;
  if (tipo === "fechamento") {
    if (servos.includes("servo_contas") || servos.includes("admin_conta_bancaria") || funcoes.includes("secretario")) {
      return "completo";
    }
    return funcoes.includes("coordenador") ? "simples" : null;
  }
  if (tipo === "pedido_mensal" || tipo === "pedido_anual") {
    return servos.includes("servo_publicacoes") || funcoes.includes("superintendente_servico") ? "completo" : null;
  }
  if (tipo === "arquivo") return funcoes.includes("secretario") ? "completo" : null;
  return servos.includes("servo_contas") || funcoes.includes("secretario") || funcoes.includes("coordenador")
    ? "completo"
    : null;
}

/** Sem escolhas gravadas: horário padrão; ligado só para o servo responsável (os outros ligam se quiserem). */
export function configPadrao(tipo: TipoLembrete, servos: FuncaoServo[], funcoes: Funcao[]): ConfigLembrete {
  const { padrao, ligadoPara } = definicaoLembrete(tipo);
  const ativo = ligadoPara.servos.some((s) => servos.includes(s)) || ligadoPara.funcoes.some((f) => funcoes.includes(f));
  return { ativo, ...padrao, extras: [], insistir: false, insistencia: "media", mes: mesDoLembrete(tipo, null) };
}

/** Mês efetivo de um lembrete: o arquivo é sempre janeiro; o pedido anual, o escolhido (padrão setembro); os demais, nenhum. */
export function mesDoLembrete(tipo: TipoLembrete, escolhido: number | null): number | null {
  if (tipo === "arquivo") return MES_ARQUIVO;
  if (tipo === "pedido_anual") return escolhido ?? MES_PADRAO_PEDIDO_ANUAL;
  return null;
}

// Relógio de Brasília ---------------------------------------------------------

const HORA = 3_600_000;
const DIA = 24 * HORA;

/** Instante → relógio de Brasília (ms com a hora local nos campos UTC). */
export function relogio(instante: Date = new Date()): number {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(instante)
      .map((p) => [p.type, p.value]),
  );
  return Date.UTC(+partes.year, +partes.month - 1, +partes.day, +partes.hour, +partes.minute, +partes.second);
}

const iso = (t: number) => new Date(t).toISOString();
const mesDo = (t: number) => iso(t).slice(0, 7);
const inicioDoMes = (mes: string) => Date.parse(`${mes}-01T00:00:00Z`);
const truncarHora = (t: number) => Math.floor(t / HORA) * HORA;
const modulo = (a: number, b: number) => ((a % b) + b) % b;

/** "2026-10-20T18" (chave da hora no relógio). */
export const chaveHora = (t: number) => iso(t).slice(0, 13);

/** Fora das 21h às 8h: o que cair no silêncio vai para as 8h seguintes. */
export function foraDoSilencio(t: number): number {
  const hora = new Date(t).getUTCHours();
  const dia = t - modulo(t, DIA);
  if (hora >= SILENCIO_INICIO) return dia + DIA + SILENCIO_FIM * HORA;
  if (hora < SILENCIO_FIM) return dia + SILENCIO_FIM * HORA;
  return t;
}

// Ciclos ------------------------------------------------------------------------

/**
 * Uma semana (depósito), um mês (fechamento, inventário) ou um trimestre (auditoria).
 * Responder "Já fiz" encerra o ciclo; o próximo começa no primeiro horário dele.
 */
export type Ciclo = {
  tipo: TipoLembrete;
  /**
   * Depósito: data do horário principal (AAAA-MM-DD); fechamento e
   * inventário: mês a que se referem; auditoria: mês da auditoria.
   */
  referencia: string;
  /** Horários do ciclo (relógio), em ordem. */
  ocorrencias: number[];
  inicio: number;
  fim: number;
};

const horarios = (c: ConfigLembrete): Horario[] => [{ dia: c.dia, hora: c.hora }, ...c.extras];

function cicloMensal(tipo: TipoLembrete, config: ConfigLembrete, referencia: string): Omit<Ciclo, "fim"> {
  // Fechamento e inventário: dias em relação ao dia 1 do mês seguinte; auditoria, pedido mensal e anuais: dias do próprio mês.
  const proprio = tipo === "auditoria" || tipo === "pedido_mensal" || tipo === "pedido_anual" || tipo === "arquivo";
  const base = inicioDoMes(proprio ? referencia : deslocarMes(referencia, 1));
  const ocorrencias = horarios(config)
    .map((h) => base + (h.dia > 0 ? h.dia - 1 : h.dia) * DIA + h.hora * HORA)
    .sort((a, b) => a - b);
  return { tipo, referencia, ocorrencias, inicio: ocorrencias[0] };
}

/** O ciclo em andamento no momento `agora` (relógio). */
export function cicloAtual(tipo: TipoLembrete, config: ConfigLembrete, agora: number): Ciclo {
  if (tipo === "deposito") {
    const hoje = agora - modulo(agora, DIA);
    let inicio = hoje - modulo(new Date(agora).getUTCDay() - config.dia, 7) * DIA + config.hora * HORA;
    if (inicio > agora) inicio -= 7 * DIA;
    const principal = config.dia * 24 + config.hora;
    const ocorrencias = horarios(config)
      .map((h) => inicio + modulo(h.dia * 24 + h.hora - principal, 7 * 24) * HORA)
      .sort((a, b) => a - b);
    return { tipo, referencia: iso(inicio).slice(0, 10), ocorrencias, inicio, fim: inicio + 7 * DIA };
  }

  const mes = mesDo(agora);
  const mesAnual = mesDoLembrete(tipo, config.mes);
  const referencias =
    mesAnual !== null
      ? [-1, 0, 1].map((k) => `${Number(mes.slice(0, 4)) + k}-${String(mesAnual).padStart(2, "0")}`)
      : tipo !== "auditoria"
        ? [-2, -1, 0, 1].map((k) => deslocarMes(mes, k))
        : [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3].map((k) => deslocarMes(mes, k)).filter((m) => Number(m.slice(5)) % 3 === 0);
  const ciclos = referencias.map((r) => cicloMensal(tipo, config, r));
  let i = ciclos.findLastIndex((c) => c.inicio <= agora);
  if (i < 0) i = 0;
  const proximo = ciclos[i + 1];
  return { ...ciclos[i], fim: proximo ? proximo.inicio : Infinity };
}

export type EstadoCiclo = {
  ultimoEnvio: string | null;
  adiadoEm: string | null;
  concluidoEm: string | null;
};

/** Próxima repetição da insistência (relógio), depois do último aviso ou do "Me lembre de novo". */
export function proximaRepeticao(config: ConfigLembrete, estado: EstadoCiclo): number | null {
  if (!config.insistir || !estado.ultimoEnvio) return null;
  const base = Math.max(
    relogio(new Date(estado.ultimoEnvio)),
    estado.adiadoEm ? relogio(new Date(estado.adiadoEm)) : 0,
  );
  return foraDoSilencio(truncarHora(base) + INTERVALO_HORAS[config.insistencia] * HORA);
}

/**
 * Deve sair um aviso agora? Um horário do ciclo já passou e ainda não teve
 * aviso depois dele (só das últimas 24 h e desde que os horários valem), ou
 * chegou a hora da insistência.
 */
export function deveAvisar(
  config: ConfigLembrete,
  ciclo: Ciclo,
  estado: EstadoCiclo | null,
  agora: number,
  /** Desde quando os horários valem (ativado_em), relógio. */
  desde: number | null,
): boolean {
  if (!config.ativo || estado?.concluidoEm) return false;
  const limite = Math.max(desde ?? -Infinity, agora - DIA);
  const ultimo = estado?.ultimoEnvio ? relogio(new Date(estado.ultimoEnvio)) : null;
  const agendado = ciclo.ocorrencias.some((o) => o <= agora && o >= limite && (ultimo === null || o > ultimo));
  if (agendado) return true;
  const repeticao = estado ? proximaRepeticao(config, estado) : null;
  return repeticao !== null && repeticao <= agora && agora < ciclo.fim;
}

const MESES_AUDITORIA = (referencia: string) =>
  [-3, -2, -1].map((k) => rotuloMes(deslocarMes(referencia, k)).split(" ")[0]);

/** "desta semana", "de outubro", "de junho, julho e agosto". */
export function rotuloCiclo(ciclo: Pick<Ciclo, "tipo" | "referencia">): string {
  if (ciclo.tipo === "deposito") {
    const [, m, d] = ciclo.referencia.split("-");
    return `da semana de ${d}/${m}`;
  }
  if (ciclo.tipo === "pedido_anual" || ciclo.tipo === "arquivo") return `de ${ciclo.referencia.slice(0, 4)}`;
  if (ciclo.tipo !== "auditoria") return `de ${rotuloMes(ciclo.referencia).split(" ")[0]}`;
  const [a, b, c] = MESES_AUDITORIA(ciclo.referencia);
  return `de ${a}, ${b} e ${c}`;
}

/** Título e texto da notificação. */
export function textoLembrete(ciclo: Pick<Ciclo, "tipo" | "referencia">, repeticao: boolean) {
  if (ciclo.tipo === "deposito") {
    return {
      titulo: "Depósito de donativos",
      texto: repeticao
        ? "O depósito dos donativos desta semana ainda não foi marcado como feito."
        : "Lembrete semanal: faça o depósito dos donativos da congregação.",
    };
  }
  if (ciclo.tipo === "fechamento") {
    const mes = rotuloMes(ciclo.referencia).split(" ")[0];
    return {
      titulo: "Fechamento de contas",
      texto: repeticao
        ? `O fechamento das contas de ${mes} ainda não foi marcado como feito.`
        : `Lembrete mensal: feche as contas de ${mes}.`,
    };
  }
  if (ciclo.tipo === "inventario") {
    const mes = rotuloMes(ciclo.referencia).split(" ")[0];
    return {
      titulo: "Inventário de publicações",
      texto: repeticao
        ? `O inventário de publicações de ${mes} ainda não foi marcado como enviado.`
        : `Lembrete mensal: envie o inventário de publicações de ${mes}.`,
    };
  }
  if (ciclo.tipo === "pedido_mensal") {
    const mes = rotuloMes(ciclo.referencia).split(" ")[0];
    return {
      titulo: "Pedido mensal de publicações",
      texto: repeticao
        ? `O pedido de publicações de ${mes} ainda não foi marcado como feito.`
        : `Lembrete mensal: faça o pedido de publicações de ${mes}.`,
    };
  }
  if (ciclo.tipo === "pedido_anual") {
    return {
      titulo: "Pedido anual de publicações",
      texto: repeticao
        ? "O pedido anual de publicações ainda não foi marcado como feito."
        : "Lembrete anual: faça o pedido anual de publicações da congregação.",
    };
  }
  if (ciclo.tipo === "arquivo") {
    return {
      titulo: "Conferência do arquivo da congregação",
      texto: repeticao
        ? "A conferência do arquivo da congregação ainda não foi marcada como feita."
        : "Lembrete anual de janeiro: confira o arquivo da congregação.",
    };
  }
  const [a, b, c] = MESES_AUDITORIA(ciclo.referencia);
  return {
    titulo: "Auditoria trimestral",
    texto: `Os arquivos para a auditoria estão prontos? (${a}, ${b} e ${c})`,
  };
}

// Validação (Server Actions) ---------------------------------------------------

const inteiro = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const horaValida = (h: unknown): h is number => inteiro(h) && HORAS_LEMBRETE.includes(h);

/** Confere o que veio da tela; null = inválido. O banco confere de novo (validar_lembrete_funcao). */
export function lerConfig(tipo: TipoLembrete, dados: unknown, papel: Papel): ConfigLembrete | null {
  const c = dados as Partial<ConfigLembrete> | null;
  if (!c || typeof c.ativo !== "boolean" || typeof c.insistir !== "boolean") return null;
  if (!inteiro(c.dia) || !diasDoLembrete(tipo, true).includes(c.dia) || !horaValida(c.hora)) return null;
  if (!c.insistencia || !(c.insistencia in INTERVALO_HORAS)) return null;
  if (!Array.isArray(c.extras) || c.extras.length > MAX_EXTRAS) return null;
  const extras: Horario[] = [];
  for (const h of c.extras) {
    if (!inteiro(h?.dia) || !diasDoLembrete(tipo, false).includes(h.dia) || !horaValida(h.hora)) return null;
    extras.push({ dia: h.dia, hora: h.hora });
  }
  if (papel === "simples" && (extras.length > 0 || c.insistir)) return null;
  const mes = c.mes === undefined || c.mes === null ? null : c.mes;
  if (mes !== null && (!inteiro(mes) || mes < 1 || mes > 12)) return null;
  return {
    ativo: c.ativo,
    dia: c.dia,
    hora: c.hora,
    extras,
    insistir: c.insistir,
    insistencia: c.insistencia,
    mes: mesDoLembrete(tipo, mes),
  };
}

export const tipoLembreteValido = (v: unknown): v is TipoLembrete =>
  v === "deposito" ||
  v === "fechamento" ||
  v === "auditoria" ||
  v === "inventario" ||
  v === "pedido_mensal" ||
  v === "pedido_anual" ||
  v === "arquivo";
