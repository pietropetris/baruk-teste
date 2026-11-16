// Tema claro ou escuro (Configurações → Aparência). A escolha fica no
// aparelho (localStorage), como as outras preferências de exibição; o
// <html data-tema="escuro"> troca a paleta (app/globals.css).
//
// "Alternado": claro de dia e escuro à noite, por horários escolhidos ou pelo
// nascer e pôr do sol do lugar (calculado aqui, sem serviço externo). As
// coordenadas e os horários ficam só neste aparelho.

export type PreferenciaTema = "claro" | "escuro" | "automatico" | "alternado";

export const CHAVE_TEMA = "baruk-tema";
export const CHAVE_ALTERNADO = "baruk-tema-alternado";

/** Evento disparado nesta aba quando a preferência muda. */
export const EVENTO_TEMA = "baruk-tema";

export type ModoAlternado = "horarios" | "sol";

/** Minutos desde a meia-noite (0–1439). `solDe`/`solAte` guardam o escuro de hoje no modo "sol". */
export type ConfigAlternado = {
  modo: ModoAlternado;
  /** Começa o escuro (horário escolhido). */
  de: number;
  /** Termina o escuro (horário escolhido). */
  ate: number;
  lat: number | null;
  lon: number | null;
  /** Pôr do sol (começa o escuro) e nascer do sol (termina), já calculados para hoje. */
  solDe: number | null;
  solAte: number | null;
};

export const PADRAO_ALTERNADO: ConfigAlternado = {
  modo: "horarios",
  de: 18 * 60,
  ate: 6 * 60,
  lat: null,
  lon: null,
  solDe: null,
  solAte: null,
};

/**
 * Roda no <head> antes da página aparecer (app/layout.tsx), para não piscar
 * o tema claro. Sem escolha salva, fica o claro. No "alternado" usa os minutos
 * já guardados (a janela do escuro), sem calcular nada.
 */
export const SCRIPT_TEMA = `(function(){try{var p=localStorage.getItem("${CHAVE_TEMA}");var e=p==="escuro"||(p==="automatico"&&matchMedia("(prefers-color-scheme: dark)").matches);if(p==="alternado"){var c=JSON.parse(localStorage.getItem("${CHAVE_ALTERNADO}")||"null")||{de:1080,ate:360};var s=c.modo==="sol"&&c.solDe!=null;var de=s?c.solDe:c.de,at=s?c.solAte:c.ate;var d=new Date(),m=d.getHours()*60+d.getMinutes();e=de>at?(m>=de||m<at):(m>=de&&m<at);}document.documentElement.dataset.tema=e?"escuro":"claro";}catch(_){}})();`;

export function lerPreferencia(): PreferenciaTema {
  try {
    const p = localStorage.getItem(CHAVE_TEMA);
    if (p === "escuro" || p === "automatico" || p === "alternado") return p;
  } catch {
    // Sem acesso ao armazenamento (navegação privada etc.): fica o claro.
  }
  return "claro";
}

/** O texto guardado do "alternado" (para useSyncExternalStore). */
export function lerAlternadoBruto(): string | null {
  try {
    return localStorage.getItem(CHAVE_ALTERNADO);
  } catch {
    return null;
  }
}

export function lerAlternado(): ConfigAlternado {
  try {
    const c = JSON.parse(lerAlternadoBruto() ?? "null") as Partial<ConfigAlternado> | null;
    if (c && (c.modo === "horarios" || c.modo === "sol")) return { ...PADRAO_ALTERNADO, ...c };
  } catch {
    // Texto inválido: volta ao padrão.
  }
  return PADRAO_ALTERNADO;
}

function sistemaEscuro(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Minutos do dia (hora local do aparelho) de uma data. */
export const minutosDoDia = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** Está no escuro? `de` > `ate` atravessa a meia-noite (ex.: 18:00 → 06:00). */
export function dentroDoEscuro(minuto: number, de: number, ate: number): boolean {
  return de > ate ? minuto >= de || minuto < ate : minuto >= de && minuto < ate;
}

/** A janela do escuro em uso: a calculada pelo sol, se houver, ou a escolhida. */
export function janelaDoEscuro(c: ConfigAlternado): { de: number; ate: number } {
  return c.modo === "sol" && c.solDe != null && c.solAte != null ? { de: c.solDe, ate: c.solAte } : { de: c.de, ate: c.ate };
}

/**
 * Nascer e pôr do sol (minutos, hora local do aparelho) numa data, no lugar
 * dado. Aproximação da NOAA (erro de poucos minutos). Null onde o sol não
 * nasce ou não se põe (dias polares).
 */
export function calcularSol(lat: number, lon: number, data: Date = new Date()): { nascer: number; por: number } | null {
  const rad = Math.PI / 180;
  const inicioAno = Date.UTC(data.getFullYear(), 0, 0);
  const dia = Math.floor((Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()) - inicioAno) / 86_400_000);
  const g = ((2 * Math.PI) / 365) * (dia - 1);
  const equacaoDoTempo =
    229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const declinacao =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const cosAngulo = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(declinacao)) - Math.tan(lat * rad) * Math.tan(declinacao);
  if (cosAngulo < -1 || cosAngulo > 1) return null;
  const angulo = Math.acos(cosAngulo) / rad;
  const deslocamento = data.getTimezoneOffset(); // minutos: UTC − local
  const paraLocal = (utc: number) => (((utc - deslocamento) % 1440) + 1440) % 1440;
  return {
    nascer: Math.round(paraLocal(720 - 4 * (lon + angulo) - equacaoDoTempo)),
    por: Math.round(paraLocal(720 - 4 * (lon - angulo) - equacaoDoTempo)),
  };
}

/** Preenche (ou limpa) o escuro de hoje no modo "sol". */
export function comSolDeHoje(c: ConfigAlternado, data: Date = new Date()): ConfigAlternado {
  if (c.modo !== "sol" || c.lat == null || c.lon == null) return { ...c, solDe: null, solAte: null };
  const sol = calcularSol(c.lat, c.lon, data);
  return { ...c, solDe: sol ? sol.por : null, solAte: sol ? sol.nascer : null };
}

/** Aplica a preferência no <html>. */
export function aplicarTema(preferencia: PreferenciaTema = lerPreferencia()) {
  let escuro = preferencia === "escuro" || (preferencia === "automatico" && sistemaEscuro());
  if (preferencia === "alternado") {
    const { de, ate } = janelaDoEscuro(lerAlternado());
    escuro = dentroDoEscuro(minutosDoDia(new Date()), de, ate);
  }
  document.documentElement.dataset.tema = escuro ? "escuro" : "claro";
}

export function salvarPreferencia(preferencia: PreferenciaTema) {
  try {
    localStorage.setItem(CHAVE_TEMA, preferencia);
  } catch {
    // Vale só até recarregar a página.
  }
  aplicarTema(preferencia);
  window.dispatchEvent(new Event(EVENTO_TEMA));
}

/** Guarda o "alternado" (com o escuro de hoje calculado) e, se for o tema em uso, aplica. */
export function salvarAlternado(config: ConfigAlternado) {
  try {
    localStorage.setItem(CHAVE_ALTERNADO, JSON.stringify(comSolDeHoje(config)));
  } catch {
    // Vale só até recarregar a página.
  }
  if (lerPreferencia() === "alternado") aplicarTema("alternado");
  window.dispatchEvent(new Event(EVENTO_TEMA));
}
