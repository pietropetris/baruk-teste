import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, PDFName, rgb, type PDFArray, type PDFNumber, type PDFString } from "pdf-lib";
import { mesesDoAnoDeServico, rotuloAnoDeServico } from "@/lib/mes";
import type { DadosS21, Designacao, ServicoIntegral, TipoServico } from "@/lib/types";

// Preenche o Registro de Publicador de Congregação (S-21) a partir do modelo
// oficial (formulário preenchível, uma página = um ano de serviço).
//
// Campos do modelo (nomes técnicos, identificados pela posição na folha):
//   900_1 nome · 900_2 nascimento · 900_5 batismo
//   900_3/900_4 masculino/feminino · 900_6/900_7 outras ovelhas/ungido
//   900_8..900_12 ancião, servo, pioneiro regular, especial, missionário
//   900_13 ano de serviço
//   linhas 20..31 = setembro..agosto; linha 32 = total:
//     901 participou (caixa) · 902 estudos · 903 pioneiro auxiliar (caixa)
//     904 horas · 905 observações

const CAMINHO_MODELO = path.join(process.cwd(), "lib", "s21", "S-21_T.pdf");
let modeloEmCache: Uint8Array | null = null;

async function modelo() {
  modeloEmCache ??= new Uint8Array(await readFile(CAMINHO_MODELO));
  return modeloEmCache;
}

export type RelatorioS21 = {
  mes: string; // "YYYY-MM-01"
  tipo_servico: TipoServico;
  horas: number;
  horas_abono: number;
  estudos: number;
  participou_ministerio: boolean;
};

export type PessoaS21 = DadosS21 & {
  nome: string;
  designacao: Designacao;
  servicoIntegral: ServicoIntegral | null;
};

export type PaginaS21 = {
  pessoa: PessoaS21;
  /** Início do ano de serviço (2026 = set/2026 a ago/2027). */
  ano: number;
  relatorios: RelatorioS21[];
  /** Observações do secretário por mês ("YYYY-MM"). */
  observacoes: Map<string, string>;
};

const CHECK = {
  masculino: "900_3_CheckBox",
  feminino: "900_4_CheckBox",
  outras_ovelhas: "900_6_CheckBox",
  ungido: "900_7_CheckBox",
  anciao: "900_8_CheckBox",
  servo_ministerial: "900_9_CheckBox",
  pioneiro_regular: "900_10_CheckBox",
  pioneiro_especial: "900_11_CheckBox",
  missionario_campo: "900_12_CheckBox",
} as const;

/** "1985-03-15" → "15/03/1985" */
function data(iso: string | null): string {
  return iso ? iso.split("-").reverse().join("/") : "";
}

/** Observação exportada: abono (só no PDF, "20h LDC") + observação do secretário. */
function observacao(abono: number, texto: string | undefined): string {
  return [abono > 0 ? `${abono}h LDC` : "", texto?.trim() ?? ""].filter(Boolean).join("; ");
}

type Retangulo = { x1: number; y1: number; x2: number; y2: number };

/**
 * O modelo tem /AcroForm /Fields vazio: os campos existem só como widgets da
 * página (o Acrobat os encontra, o pdf-lib não). Na memória — o arquivo não é
 * alterado — registra os campos de texto e separa as caixas de seleção
 * (nome → retângulo), retirando-as da página: a aparência "marcada" do modelo
 * fica enorme e deslocada ao achatar, então a marca é desenhada diretamente.
 */
function prepararModelo(doc: PDFDocument): Map<string, Retangulo> {
  const pagina = doc.getPage(0).node;
  const annots = pagina.Annots();
  const caixas = new Map<string, Retangulo>();
  const campos = [];
  const manter = [];

  for (let i = 0; i < (annots?.size() ?? 0); i++) {
    const ref = annots!.get(i);
    const widget = doc.context.lookup(ref) as unknown as { get(n: PDFName): unknown };
    const tipo = widget.get(PDFName.of("FT"));
    if (tipo === PDFName.of("Btn")) {
      const nome = (widget.get(PDFName.of("T")) as PDFString).decodeText();
      const [x1, y1, x2, y2] = (widget.get(PDFName.of("Rect")) as PDFArray)
        .asArray()
        .map((n) => (n as PDFNumber).asNumber());
      caixas.set(nome, { x1, y1, x2, y2 });
      continue;
    }
    if (tipo) campos.push(ref);
    manter.push(ref);
  }

  pagina.set(PDFName.of("Annots"), doc.context.obj(manter));
  doc.catalog.getOrCreateAcroForm().dict.set(PDFName.of("Fields"), doc.context.obj(campos));
  return caixas;
}

async function preencherPagina(p: PaginaS21): Promise<PDFDocument> {
  const doc = await PDFDocument.load(await modelo());
  const caixas = prepararModelo(doc);
  const form = doc.getForm();
  const pagina = doc.getPage(0);
  const texto = (nome: string, valor: string) => form.getTextField(nome).setText(valor);
  /** Desenha um "✓" dentro do retângulo da caixa. */
  const marcar = (nome: string) => {
    const r = caixas.get(nome);
    if (!r) throw new Error(`Caixa não encontrada no modelo do S-21: ${nome}`);
    const l = r.x2 - r.x1;
    const a = r.y2 - r.y1;
    const traco = { thickness: 1.3, color: rgb(0, 0, 0) };
    const meio = { x: r.x1 + l * 0.42, y: r.y1 + a * 0.2 };
    pagina.drawLine({ start: { x: r.x1 + l * 0.18, y: r.y1 + a * 0.5 }, end: meio, ...traco });
    pagina.drawLine({ start: meio, end: { x: r.x1 + l * 0.86, y: r.y1 + a * 0.86 }, ...traco });
  };

  // Cabeçalho
  texto("900_1_Text_SanSerif", p.pessoa.nome);
  texto("900_2_Text_SanSerif", data(p.pessoa.data_nascimento));
  texto("900_5_Text_SanSerif", data(p.pessoa.data_batismo));
  if (p.pessoa.sexo) marcar(CHECK[p.pessoa.sexo]);
  marcar(CHECK[p.pessoa.esperanca]);
  if (p.pessoa.designacao !== "publicador") marcar(CHECK[p.pessoa.designacao]);
  if (p.pessoa.servicoIntegral) marcar(CHECK[p.pessoa.servicoIntegral]);
  texto("900_13_Text_C_SanSerif", rotuloAnoDeServico(p.ano));

  // Meses (setembro a agosto)
  const porMes = new Map(p.relatorios.map((r) => [r.mes.slice(0, 7), r]));
  let totalHoras = 0;
  let totalAbono = 0;
  let algumaHora = false;

  mesesDoAnoDeServico(p.ano).forEach((mes, i) => {
    const linha = 20 + i;
    const r = porMes.get(mes);
    const obs = observacao(r?.horas_abono ?? 0, p.observacoes.get(mes));
    if (obs) texto(`905_${linha}_Text_SanSerif`, obs);
    if (!r) return;

    if (r.participou_ministerio) marcar(`901_${linha}_CheckBox`);
    texto(`902_${linha}_Text_C_SanSerif`, String(r.estudos));
    if (r.tipo_servico === "pioneiro_auxiliar") marcar(`903_${linha}_CheckBox`);
    // Horas: só as de campo, e só de quem relata horas no mês.
    if (r.tipo_servico !== "publicador") {
      texto(`904_${linha}_S21_Value`, String(r.horas));
      totalHoras += r.horas;
      totalAbono += r.horas_abono;
      algumaHora = true;
    }
  });

  if (algumaHora) texto("904_32_S21_Value", String(totalHoras));
  if (totalAbono > 0) texto("905_32_Text_SanSerif", `${totalAbono}h LDC`);

  // Achata os campos: o PDF final fica com o conteúdo fixo, igual na tela e no
  // papel, e várias páginas podem ser unidas sem conflito de nomes de campo.
  form.flatten();
  return doc;
}

/** Gera um único PDF com uma página por pessoa e ano de serviço, na ordem recebida. */
export async function gerarS21(paginas: PaginaS21[]): Promise<Uint8Array> {
  const final = await PDFDocument.create();
  final.setTitle("Registro de Publicador de Congregação (S-21)");
  final.setCreator("Baruk");

  for (const pagina of paginas) {
    const preenchida = await preencherPagina(pagina);
    const [copia] = await final.copyPages(preenchida, [0]);
    final.addPage(copia);
  }
  return final.save();
}
