import { zip } from "@/lib/contatos/zip";
import { AREA_FINAL, cabecalhoPagina, linha, prepararIcones, rodapePagina } from "./desenho";
import { desenharMeio, ICONES_MEIO } from "./meio-semana";
import { MODELO, type Fontes } from "./modelo";
import type { DadosExportacao, SemanaExportada } from "./tipos";

// Monta as folhas A4 no canvas e entrega JPEG (uma folha = um arquivo; várias
// viram um .zip) ou PDF (uma imagem por página, via pdf-lib). A mesma
// imagem serve para os dois formatos, então PDF e JPEG saem idênticos.
// O texto do PDF é imagem (não dá para selecionar); em compensação o desenho
// não depende de fontes do aparelho de quem abre.

const ESPACO_ENTRE_REUNIOES = 24;

/** Quantas reuniões do meio de semana cabem por folha. */
export const MEIO_POR_FOLHA = 2;

export function folhasMeio(semanas: SemanaExportada[]): SemanaExportada[][] {
  const folhas: SemanaExportada[][] = [];
  for (let i = 0; i < semanas.length; i += MEIO_POR_FOLHA) folhas.push(semanas.slice(i, i + MEIO_POR_FOLHA));
  return folhas;
}

const dataDeHoje = () => new Date().toLocaleDateString("pt-BR");

/** Desenha uma folha no canvas, no dpi pedido (o canvas é redimensionado). */
export function desenharFolhaMeio(
  canvas: HTMLCanvasElement,
  dpi: number,
  fontes: Fontes,
  congregacao: string,
  reunioes: SemanaExportada[],
  numero: number,
  total: number,
) {
  const { pagina, cores } = MODELO;
  const k = dpi / 72;
  canvas.width = Math.round(pagina.largura * k);
  canvas.height = Math.round(pagina.altura * k);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("O navegador não conseguiu criar a imagem.");

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = cores.papel;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / pagina.largura, canvas.height / pagina.altura);

  const topo = cabecalhoPagina(ctx, fontes, congregacao, "Reunião do meio de semana");
  const altura = (AREA_FINAL - topo - ESPACO_ENTRE_REUNIOES) / MEIO_POR_FOLHA;
  const larguraUtil = pagina.largura - 2 * pagina.margem;

  reunioes.forEach((r, i) => {
    const y = topo + i * (altura + ESPACO_ENTRE_REUNIOES);
    desenharMeio(ctx, fontes, r, pagina.margem, y, larguraUtil, altura);
  });
  if (reunioes.length > 1) {
    const ym = topo + altura + ESPACO_ENTRE_REUNIOES / 2;
    linha(ctx, pagina.margem, ym, pagina.largura - pagina.margem, ym, cores.linha, 0.5, [2, 3]);
  }
  rodapePagina(ctx, fontes, numero, total, dataDeHoje());
}

/** Carrega o que o desenho precisa (ícones). */
export const prepararMeioExportacao = () => prepararIcones(ICONES_MEIO);

function paraJpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new Error("Não foi possível gerar a imagem."));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      "image/jpeg",
      MODELO.qualidadeJpeg,
    );
  });
}

/** Uma imagem JPEG por folha, geradas uma de cada vez (memória). */
export async function gerarJpegsMeio(
  dados: DadosExportacao,
  fontes: Fontes,
  aoProgresso?: (feitas: number, total: number) => void,
): Promise<Uint8Array[]> {
  await prepararMeioExportacao();
  const folhas = folhasMeio(dados.semanas);
  const saida: Uint8Array[] = [];
  for (let i = 0; i < folhas.length; i++) {
    const canvas = document.createElement("canvas");
    desenharFolhaMeio(canvas, MODELO.dpiExportacao, fontes, dados.congregacao, folhas[i], i + 1, folhas.length);
    saida.push(await paraJpeg(canvas));
    canvas.width = 0;
    canvas.height = 0;
    aoProgresso?.(i + 1, folhas.length);
    // Deixa o navegador respirar entre folhas grandes.
    await new Promise((r) => setTimeout(r, 0));
  }
  return saida;
}

/** PDF A4 com uma imagem por página. */
export async function montarPdf(jpegs: Uint8Array[], titulo: string): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(titulo);
  pdf.setCreator("Baruk");
  pdf.setProducer("Baruk");
  for (const bytes of jpegs) {
    const imagem = await pdf.embedJpg(bytes);
    const pagina = pdf.addPage([MODELO.pagina.largura, MODELO.pagina.altura]);
    pagina.drawImage(imagem, { x: 0, y: 0, width: MODELO.pagina.largura, height: MODELO.pagina.altura });
  }
  return pdf.save();
}

/** Um JPEG vira .jpg; vários viram um .zip com um .jpg por folha. */
export function empacotarJpegs(jpegs: Uint8Array[], base: string): { nome: string; bytes: Uint8Array; tipo: string } {
  if (jpegs.length === 1) return { nome: `${base}.jpg`, bytes: jpegs[0], tipo: "image/jpeg" };
  const largura = String(jpegs.length).length;
  const arquivos = jpegs.map((conteudo, i) => ({
    nome: `${base}-folha-${String(i + 1).padStart(Math.max(2, largura), "0")}.jpg`,
    conteudo,
  }));
  return { nome: `${base}.zip`, bytes: zip(arquivos), tipo: "application/zip" };
}

export function baixar(nome: string, bytes: Uint8Array, tipo: string) {
  const blob = new Blob([bytes as BlobPart], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
