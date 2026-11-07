import { ICONES_EXPORTACAO, type IconeExportacao } from "./icones";
import { MODELO, type Fontes } from "./modelo";
import { PENA_CAMINHOS, PENA_VIEWBOX } from "./pena";

// Peças de desenho compartilhadas pelas exportações (canvas 2D, unidades em
// pontos). Só roda no navegador.

export type Peso = 400 | 500 | 600 | 700;

export type Estilo = {
  familia: string;
  tamanho: number;
  peso?: Peso;
  cor: string;
  italico?: boolean;
};

const fonte = (e: Estilo) => `${e.italico ? "italic " : ""}${e.peso ?? 400} ${e.tamanho}px ${e.familia}`;

/** Largura do texto no estilo dado. */
export function largura(ctx: CanvasRenderingContext2D, texto: string, e: Estilo): number {
  ctx.font = fonte(e);
  return ctx.measureText(texto).width;
}

/** Corta o texto com reticências para caber em `max`. */
export function caber(ctx: CanvasRenderingContext2D, texto: string, e: Estilo, max: number): string {
  ctx.font = fonte(e);
  if (ctx.measureText(texto).width <= max) return texto;
  let fim = texto.length;
  while (fim > 1 && ctx.measureText(`${texto.slice(0, fim).trimEnd()}…`).width > max) fim--;
  return `${texto.slice(0, fim).trimEnd()}…`;
}

/** Escreve o texto com a base em y; devolve a largura usada. */
export function texto(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  e: Estilo,
  opcoes: { alinhar?: "left" | "right" | "center"; max?: number } = {},
): number {
  const final = opcoes.max ? caber(ctx, s, e, opcoes.max) : s;
  ctx.font = fonte(e);
  ctx.fillStyle = e.cor;
  ctx.textAlign = opcoes.alinhar ?? "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(final, x, y);
  return ctx.measureText(final).width;
}

/** Texto em caixa alta com espaço entre as letras (sem depender de ctx.letterSpacing). */
export function espacado(
  ctx: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  e: Estilo,
  espaco: number,
  alinhar: "left" | "right" = "left",
): number {
  const t = s.toUpperCase();
  ctx.font = fonte(e);
  const larguras = [...t].map((c) => ctx.measureText(c).width);
  const total = larguras.reduce((a, b) => a + b, 0) + espaco * Math.max(0, t.length - 1);
  let cursor = alinhar === "right" ? x - total : x;
  ctx.fillStyle = e.cor;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  [...t].forEach((c, i) => {
    ctx.fillText(c, cursor, y);
    cursor += larguras[i] + espaco;
  });
  return total;
}

export function linha(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cor: string,
  espessura = 0.5,
  tracejado: number[] = [],
) {
  ctx.save();
  ctx.strokeStyle = cor;
  ctx.lineWidth = espessura;
  ctx.setLineDash(tracejado);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

export function retangulo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  opcoes: { preencher?: string; contorno?: string; espessura?: number; raio?: number },
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, opcoes.raio ?? 0);
  if (opcoes.preencher) {
    ctx.fillStyle = opcoes.preencher;
    ctx.fill();
  }
  if (opcoes.contorno) {
    ctx.strokeStyle = opcoes.contorno;
    ctx.lineWidth = opcoes.espessura ?? 0.6;
    ctx.stroke();
  }
}

// Ícones (lucide) --------------------------------------------------------------

const imagens = new Map<string, HTMLImageElement>();

const chaveIcone = (nome: IconeExportacao, cor: string) => `${nome}|${cor}`;

/** Carrega os ícones (nome + cor) antes de desenhar; o desenho em si é síncrono. */
export async function prepararIcones(pedidos: { nome: IconeExportacao; cor: string }[]) {
  await Promise.all(
    pedidos.map(async ({ nome, cor }) => {
      const chave = chaveIcone(nome, cor);
      if (imagens.has(chave)) return;
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="192" height="192" fill="none" ` +
        `stroke="${cor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICONES_EXPORTACAO[nome]}</svg>`;
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await img.decode();
      imagens.set(chave, img);
    }),
  );
}

export function icone(
  ctx: CanvasRenderingContext2D,
  nome: IconeExportacao,
  cor: string,
  x: number,
  y: number,
  tamanho: number,
) {
  const img = imagens.get(chaveIcone(nome, cor));
  if (img) ctx.drawImage(img, x, y, tamanho, tamanho);
}

// Pena do Baruk -----------------------------------------------------------------

export function pena(ctx: CanvasRenderingContext2D, x: number, y: number, altura: number, cor: string) {
  const k = altura / PENA_VIEWBOX.altura;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.translate(-PENA_VIEWBOX.x, -PENA_VIEWBOX.y);
  ctx.fillStyle = cor;
  for (const { d, regra } of PENA_CAMINHOS) ctx.fill(new Path2D(d), regra);
  ctx.restore();
}

// Fontes -------------------------------------------------------------------------

/** Fonte do corpo = a do app (Geist); espera carregar os pesos usados. */
export async function carregarFontes(): Promise<Fontes> {
  const corpo = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  await Promise.all(
    [400, 500, 600, 700].map((p) => document.fonts.load(`${p} 12px ${corpo}`).catch(() => [])),
  );
  return { corpo, titulo: MODELO.fonteTitulo };
}

// Página ---------------------------------------------------------------------------

/** Cabeçalho comum: pena, congregação, título da exportação. Devolve o y onde o conteúdo começa. */
export function cabecalhoPagina(
  ctx: CanvasRenderingContext2D,
  fontes: Fontes,
  congregacao: string,
  titulo: string,
): number {
  const { pagina, cores } = MODELO;
  const x = pagina.margem;
  const direita = pagina.largura - pagina.margem;
  const y = pagina.topo;

  pena(ctx, x, y - 2, 24, cores.verde);
  texto(ctx, congregacao, x + 28, y + 11, { familia: fontes.titulo, tamanho: 13, peso: 700, cor: cores.verde }, { max: 300 });
  espacado(ctx, "Congregação", x + 28, y + 21, { familia: fontes.corpo, tamanho: 5.8, peso: 500, cor: cores.suave }, 1.4);

  espacado(ctx, "Designações", direita, y + 8, { familia: fontes.corpo, tamanho: 6, peso: 600, cor: cores.douradoEscuro }, 1.6, "right");
  texto(
    ctx,
    titulo,
    direita,
    y + 22,
    { familia: fontes.titulo, tamanho: 12.5, cor: cores.verde, italico: true },
    { alinhar: "right" },
  );

  const yLinha = y + 32;
  linha(ctx, x, yLinha, direita, yLinha, cores.dourado, 0.8);
  linha(ctx, x, yLinha, x + 56, yLinha, cores.verde, 2.2);
  return yLinha + 14;
}

/** Rodapé comum: fio fino, "gerado pelo Baruk" e a página. */
export function rodapePagina(ctx: CanvasRenderingContext2D, fontes: Fontes, numero: number, total: number, data: string) {
  const { pagina, cores } = MODELO;
  const x = pagina.margem;
  const direita = pagina.largura - pagina.margem;
  const y = pagina.altura - pagina.base;
  linha(ctx, x, y - 10, direita, y - 10, cores.linha, 0.5);
  pena(ctx, x, y - 6, 9, cores.apagado);
  texto(ctx, `Gerado pelo Baruk em ${data}`, x + 13, y + 1, { familia: fontes.corpo, tamanho: 6.3, cor: cores.suave });
  texto(ctx, `Página ${numero} de ${total}`, direita, y + 1, { familia: fontes.corpo, tamanho: 6.3, cor: cores.suave }, { alinhar: "right" });
}

/** Área útil do conteúdo: do fim do cabeçalho ao começo do rodapé. */
export const AREA_FINAL = MODELO.pagina.altura - MODELO.pagina.base - 18;
