// Modelo visual das exportações de designações (PDF e JPEG). Tudo em pontos
// (1 pt = 1/72 de polegada) numa folha A4 em pé; o desenho é feito num canvas
// e escalado para o dpi pedido. Cores fixas, nada de variáveis CSS: o modo
// escuro do app não pode mudar o papel.
//
// Este objeto é o ponto de partida da personalização futura do layout (dentro
// do Baruk ou por modelo importado; ver docs/roadmap.md).

export const MODELO = {
  pagina: {
    largura: 595.28,
    altura: 841.89,
    margem: 36,
    topo: 30,
    base: 30,
  },
  cores: {
    verde: "#173D35",
    verdeMedio: "#2F5D52",
    dourado: "#D8C39A",
    douradoEscuro: "#8C7842",
    vinho: "#7A3B46",
    marfim: "#F5F0E5",
    texto: "#1F2A27",
    suave: "#66726E",
    apagado: "#A9B1AD",
    linha: "#DAD5C8",
    papel: "#FFFFFF",
  },
  /** Fonte dos títulos (serifada, do sistema); a do corpo vem do app (Geist). */
  fonteTitulo: 'Georgia, "Times New Roman", serif',
  /** Resolução da folha exportada e da prévia. */
  dpiExportacao: 300,
  dpiPrevia: 96,
  qualidadeJpeg: 0.92,
} as const;

export type Fontes = { corpo: string; titulo: string };

export const MESES_EXTENSO = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** "3 – 9 de novembro" (ou "28 de dezembro – 3 de janeiro"). */
export function intervaloSemana(semana: string): string {
  const [a, m, d] = semana.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m - 1, d + 6));
  const d2 = fim.getUTCDate();
  const m2 = fim.getUTCMonth();
  if (m - 1 === m2) return `${d} – ${d2} de ${MESES_EXTENSO[m2]}`;
  return `${d} de ${MESES_EXTENSO[m - 1]} – ${d2} de ${MESES_EXTENSO[m2]}`;
}

/** Ano da segunda-feira da semana (para o rodapé de semanas que viram o ano). */
export const anoDaSemana = (semana: string) => Number(semana.slice(0, 4));
