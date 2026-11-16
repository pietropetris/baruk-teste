import { somarDias } from "@/lib/designacoes/semana";
import { MAXIMO_MINUTOS } from "@/lib/diario";

// Interpreta, só com regras (sem IA), a fala de um registro de horas do
// diário: "duas horas e meia ontem", "1h30 no dia 12 ldc", "quarenta e cinco
// minutos hoje nota carrinho". Funciona sobre o texto de qualquer motor de voz
// (lib/voz/); o motor com IA/Whisper só melhora a transcrição.

export type HorasFaladas = {
  /** Minutos, se a pessoa falou o tempo. */
  minutos: number | null;
  /** "AAAA-MM-DD", se falou o dia (hoje, ontem, dia 12, segunda…). */
  data: string | null;
  /** Falou em LDC/abono/construção. */
  ldc: boolean;
  /** Texto depois de "nota"/"observação". */
  nota: string | null;
};

const SEM_ACENTO = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");

const UNIDADES: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19,
};
const DEZENAS: Record<string, number> = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50 };

/** "quarenta e cinco" → "45"; "duas" → "2". Só números até 59. */
function numerosPorExtenso(t: string): string {
  return t
    .replace(/\b(vinte|trinta|quarenta|cinquenta)(?:\s+e\s+(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove))?\b/g, (_, d, u) =>
      String(DEZENAS[d] + (u ? UNIDADES[u] : 0)),
    )
    .replace(/\b(zero|uma?|duas?|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove)\b/g, (p) =>
      String(UNIDADES[p]),
    );
}

const DIAS_SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

function minutosFalados(t: string): number | null {
  let m: RegExpMatchArray | null;
  // 1:30
  if ((m = t.match(/\b(\d{1,2}):(\d{2})\b/))) return Number(m[1]) * 60 + Number(m[2]);
  // "2 horas", "1h30", "2 horas e meia", "2 horas e 15 minutos"
  if ((m = t.match(/\b(\d{1,2})\s*(?:horas?\b|h(?![a-z]))(?:\s*e\s*(meia)\b|\s*e?\s*(\d{1,2})\b(?![\/\d]|\s*(?:h|horas?|de)\b))?/))) {
    return Number(m[1]) * 60 + (m[2] ? 30 : Number(m[3] ?? 0));
  }
  // "meia hora", "hora e meia"
  if (/\bhora e meia\b/.test(t)) return 90;
  if (/\bmeia hora\b/.test(t)) return 30;
  // 2,5 horas
  if ((m = t.match(/\b(\d{1,2})[.,](\d{1,2})\s*horas?\b/))) return Math.round(Number(`${m[1]}.${m[2]}`) * 60);
  // 45 minutos
  if ((m = t.match(/\b(\d{1,3})\s*min\w*\b/))) return Number(m[1]);
  return null;
}

/** Interpreta a fala; `hoje` é "AAAA-MM-DD" (hora do aparelho). */
export function interpretarHoras(fala: string, hoje: string): HorasFaladas {
  let t = SEM_ACENTO(fala.toLowerCase()).replace(/\s+/g, " ").trim();

  // Nota: o que vem depois de "nota"/"observacao"/"anota" sai do resto da análise.
  let nota: string | null = null;
  const n = t.match(/\b(?:nota|observacao|anota(?:cao)?|anote)\s*:?\s+(.+)$/);
  if (n) {
    nota = fala.slice(fala.length - n[1].length).trim() || null;
    t = t.slice(0, n.index).trim();
  }

  t = numerosPorExtenso(t);

  const ldc = /\b(ldc|abono|construcao)\b/.test(t);

  // Data.
  let data: string | null = null;
  let m: RegExpMatchArray | null;
  if (/\banteontem\b/.test(t)) data = somarDias(hoje, -2);
  else if (/\bontem\b/.test(t)) data = somarDias(hoje, -1);
  else if (/\bhoje\b/.test(t)) data = hoje;
  else if ((m = t.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\b/))) {
    const ano = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : Number(hoje.slice(0, 4));
    data = `${ano}-${String(Number(m[2])).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
  } else if ((m = t.match(/\bdia (\d{1,2})\b/))) {
    // Dia do mês de hoje (ou do mês anterior, se for depois de hoje).
    const d = Number(m[1]);
    const mesHoje = hoje.slice(0, 7);
    data = `${mesHoje}-${String(d).padStart(2, "0")}`;
    if (data > hoje) {
      const [a, mm] = mesHoje.split("-").map(Number);
      const ant = mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, "0")}`;
      data = `${ant}-${String(d).padStart(2, "0")}`;
    }
  } else {
    // Dia da semana: o mais recente (hoje inclusive).
    const i = DIAS_SEMANA.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
    if (i >= 0) {
      const [a, mm, dd] = hoje.split("-").map(Number);
      const atual = new Date(Date.UTC(a, mm - 1, dd)).getUTCDay();
      data = somarDias(hoje, -((atual - i + 7) % 7));
    }
  }
  if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) data = null;

  const minutos = minutosFalados(t);
  return { minutos: minutos !== null && minutos > 0 && minutos <= MAXIMO_MINUTOS ? minutos : null, data, ldc, nota };
}
