// Diário de horas: lançamentos do dia a dia, guardados só no aparelho da
// pessoa (localStorage). Nada vai para o servidor; o que chega ao secretário
// é o relatório mensal, em horas inteiras. Os minutos que sobram num mês
// passam para o seguinte (separados para horas de campo e LDC).

export type Lancamento = {
  id: string;
  /** "YYYY-MM-DD" */
  data: string;
  minutos: number;
  /** Horas de LDC (abono), só do pioneiro regular. */
  ldc: boolean;
  nota?: string;
  criadoEm: string;
};

export type Diario = {
  versao: 1;
  lancamentos: Lancamento[];
  /** Meses ("YYYY-MM") marcados como "Estou de pioneiro auxiliar". */
  auxiliar: string[];
};

export const DIARIO_VAZIO: Diario = { versao: 1, lancamentos: [], auxiliar: [] };

/** Formato do arquivo de cópia (Exportar/Importar). */
export const FORMATO_COPIA = "baruk-diario";

/** Um lançamento não passa de 24 h. */
export const MAXIMO_MINUTOS = 24 * 60;

const chave = (pessoaId: string) => `baruk:diario:v1:${pessoaId}`;

// ---------------------------------------------------------------------------
// Armazenamento

export function lerDiario(pessoaId: string): Diario {
  try {
    const bruto = localStorage.getItem(chave(pessoaId));
    return bruto ? normalizar(JSON.parse(bruto)) ?? DIARIO_VAZIO : DIARIO_VAZIO;
  } catch {
    return DIARIO_VAZIO;
  }
}

/** Grava o diário; devolve false se o navegador recusar (sem espaço, modo privado). */
export function gravarDiario(pessoaId: string, diario: Diario): boolean {
  try {
    localStorage.setItem(chave(pessoaId), JSON.stringify(diario));
    return true;
  } catch {
    return false;
  }
}

/** Pede ao navegador para não apagar os dados do Baruk quando faltar espaço. */
export function pedirArmazenamentoPersistente() {
  try {
    void navigator.storage?.persist?.();
  } catch {
    // Sem suporte: segue normalmente.
  }
}

/** Valida um diário lido do armazenamento ou de um arquivo de cópia. */
export function normalizar(dados: unknown): Diario | null {
  if (!dados || typeof dados !== "object") return null;
  const d = dados as { lancamentos?: unknown; auxiliar?: unknown };
  if (!Array.isArray(d.lancamentos)) return null;
  const lancamentos: Lancamento[] = [];
  for (const l of d.lancamentos as Partial<Lancamento>[]) {
    if (
      typeof l?.id !== "string" ||
      typeof l.data !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(l.data) ||
      typeof l.minutos !== "number" ||
      !Number.isInteger(l.minutos) ||
      l.minutos <= 0 ||
      l.minutos > MAXIMO_MINUTOS
    ) {
      continue;
    }
    lancamentos.push({
      id: l.id,
      data: l.data,
      minutos: l.minutos,
      ldc: l.ldc === true,
      nota: typeof l.nota === "string" && l.nota.trim() ? l.nota.trim().slice(0, 200) : undefined,
      criadoEm: typeof l.criadoEm === "string" ? l.criadoEm : new Date().toISOString(),
    });
  }
  const auxiliar = Array.isArray(d.auxiliar)
    ? (d.auxiliar as unknown[]).filter((m): m is string => typeof m === "string" && /^\d{4}-\d{2}$/.test(m))
    : [];
  return { versao: 1, lancamentos, auxiliar };
}

/** Junta uma cópia importada ao diário atual (pelo id; nada é apagado). */
export function juntarDiarios(atual: Diario, copia: Diario): { diario: Diario; novos: number } {
  const ids = new Set(atual.lancamentos.map((l) => l.id));
  const novos = copia.lancamentos.filter((l) => !ids.has(l.id));
  return {
    diario: {
      versao: 1,
      lancamentos: [...atual.lancamentos, ...novos],
      auxiliar: [...new Set([...atual.auxiliar, ...copia.auxiliar])].sort(),
    },
    novos: novos.length,
  };
}

export function novoId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

// ---------------------------------------------------------------------------
// Duração: texto ⇄ minutos

/**
 * Lê a duração digitada. Número sozinho = horas ("2" = 2 h, "1,5" = 1 h 30);
 * aceita também "1:30", "1h30", "1h", "45min" e "45m".
 */
export function lerDuracao(texto: string): number | null {
  const t = texto.trim().toLowerCase().replace(/\s+/g, "");
  if (!t) return null;
  let minutos: number | null = null;
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d{1,2}):(\d{1,2})$/))) {
    minutos = Number(m[1]) * 60 + Number(m[2]);
  } else if ((m = t.match(/^(\d{1,2})h(?:(\d{1,2})(?:m|min)?)?$/))) {
    minutos = Number(m[1]) * 60 + Number(m[2] ?? 0);
  } else if ((m = t.match(/^(\d{1,4})(?:m|min)$/))) {
    minutos = Number(m[1]);
  } else if ((m = t.match(/^(\d{1,2})(?:[.,](\d{1,2}))?$/))) {
    minutos = Math.round(Number(`${m[1]}.${m[2] ?? 0}`) * 60);
  }
  return minutos !== null && minutos > 0 && minutos <= MAXIMO_MINUTOS ? minutos : null;
}

/** 90 → "1 h 30 min"; 60 → "1 h"; 20 → "20 min"; 0 → "0 h". */
export function formatarDuracao(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h && m) return `${h} h ${m} min`;
  if (m) return `${m} min`;
  return `${h} h`;
}

/** Texto para o campo: 90 → "1:30". */
export function duracaoParaCampo(minutos: number): string {
  return `${Math.floor(minutos / 60)}:${String(minutos % 60).padStart(2, "0")}`;
}

// ---------------------------------------------------------------------------
// Totais do mês, com a sobra de minutos

export type TotalMes = {
  /** Minutos lançados no mês. */
  minutos: number;
  /** Minutos que vieram do mês anterior. */
  sobraAnterior: number;
  /** Horas inteiras para o relatório. */
  horas: number;
  /** Minutos que passam para o mês seguinte. */
  sobra: number;
};

export type TotaisMes = { campo: TotalMes; ldc: TotalMes };

const mesDe = (data: string) => data.slice(0, 7);

function proximoMes(mes: string): string {
  const [ano, m] = mes.split("-").map(Number);
  return m === 12 ? `${ano + 1}-01` : `${ano}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Totais de um mês. A sobra percorre os meses em ordem desde o primeiro
 * lançamento: total = lançado + sobra anterior; horas = parte inteira; o
 * resto passa adiante (inclusive por meses sem lançamento).
 */
export function totaisDoMes(lancamentos: Lancamento[], mes: string): TotaisMes {
  const vazio = (): TotalMes => ({ minutos: 0, sobraAnterior: 0, horas: 0, sobra: 0 });
  if (lancamentos.length === 0) return { campo: vazio(), ldc: vazio() };

  const porMes = new Map<string, { campo: number; ldc: number }>();
  for (const l of lancamentos) {
    const k = mesDe(l.data);
    const soma = porMes.get(k) ?? { campo: 0, ldc: 0 };
    if (l.ldc) soma.ldc += l.minutos;
    else soma.campo += l.minutos;
    porMes.set(k, soma);
  }

  const primeiro = [...porMes.keys()].sort()[0];
  let sobraCampo = 0;
  let sobraLdc = 0;
  for (let m = primeiro; m < mes; m = proximoMes(m)) {
    const s = porMes.get(m);
    sobraCampo = (sobraCampo + (s?.campo ?? 0)) % 60;
    sobraLdc = (sobraLdc + (s?.ldc ?? 0)) % 60;
  }

  const doMes = porMes.get(mes) ?? { campo: 0, ldc: 0 };
  const total = (minutos: number, sobraAnterior: number): TotalMes => ({
    minutos,
    sobraAnterior,
    horas: Math.floor((minutos + sobraAnterior) / 60),
    sobra: (minutos + sobraAnterior) % 60,
  });
  return { campo: total(doMes.campo, sobraCampo), ldc: total(doMes.ldc, sobraLdc) };
}

/** Lançamentos de um mês, do dia mais recente para o mais antigo. */
export function lancamentosDoMes(lancamentos: Lancamento[], mes: string): Lancamento[] {
  return lancamentos
    .filter((l) => mesDe(l.data) === mes)
    .sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm));
}

/** Data de hoje no aparelho, "YYYY-MM-DD". */
export function hojeLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Avisa a tela de Registrar horas aberta que o diário mudou (ex.: pelo assistente de voz). */
export const EVENTO_DIARIO = "baruk:diario-alterado";
