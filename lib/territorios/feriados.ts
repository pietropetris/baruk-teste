// Feriados nacionais do Brasil (sem API externa), para a Análise de territórios saber se uma
// saída caiu num feriado. Não cobre feriados estaduais nem municipais (dependem do lugar).

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

const texto = (d: Date) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

const somar = (d: Date, dias: number) => new Date(d.getTime() + dias * 86_400_000);

const FIXOS: Record<string, string> = {
  "01-01": "Confraternização Universal",
  "04-21": "Tiradentes",
  "05-01": "Dia do Trabalho",
  "09-07": "Independência",
  "10-12": "Nossa Senhora Aparecida",
  "11-02": "Finados",
  "11-15": "Proclamação da República",
  "11-20": "Consciência Negra",
  "12-25": "Natal",
};

const cache = new Map<number, Map<string, string>>();

function doAno(ano: number): Map<string, string> {
  const guardado = cache.get(ano);
  if (guardado) return guardado;
  const mapa = new Map<string, string>();
  for (const [md, nome] of Object.entries(FIXOS)) mapa.set(`${ano}-${md}`, nome);
  const p = pascoa(ano);
  mapa.set(texto(somar(p, -48)), "Carnaval");
  mapa.set(texto(somar(p, -47)), "Carnaval");
  mapa.set(texto(somar(p, -2)), "Sexta-feira Santa");
  mapa.set(texto(somar(p, 60)), "Corpus Christi");
  cache.set(ano, mapa);
  return mapa;
}

/** Nome do feriado nacional em "AAAA-MM-DD", ou nulo. */
export function feriadoNacional(data: string): string | null {
  const ano = Number(data.slice(0, 4));
  return Number.isInteger(ano) ? (doAno(ano).get(data) ?? null) : null;
}
