import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont } from "pdf-lib";
import { campo, SEPARADOR } from "@/lib/exportacao/csv";
import { linhaEmergencia, linhasEndereco, linhasPessoa, temEmergencia, type PessoaContato } from "./lista";
import { zip } from "./zip";

// Exportação da lista de contatos: PDF, tabela (CSV para o Excel) e Word
// (.docx). Formatação simples: um bloco por pessoa, em ordem alfabética.

export type Cabecalho = { congregacao: string; data: string };

// --- PDF --------------------------------------------------------------------

const A4 = { largura: 595.28, altura: 841.89 };
const MARGEM = 50;

/** Troca caracteres fora do WinAnsi (fontes padrão do PDF) por "?". */
function seguro(fonte: PDFFont, texto: string): string {
  return [...texto]
    .map((ch) => {
      try {
        fonte.encodeText(ch);
        return ch;
      } catch {
        return "?";
      }
    })
    .join("");
}

/** Quebra o texto em linhas que cabem na largura. */
function quebrar(fonte: PDFFont, tamanho: number, texto: string, largura: number): string[] {
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of texto.split(" ")) {
    const teste = atual ? `${atual} ${palavra}` : palavra;
    if (atual && fonte.widthOfTextAtSize(teste, tamanho) > largura) {
      linhas.push(atual);
      atual = palavra;
    } else atual = teste;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

export async function gerarPdfContatos(
  pessoas: PessoaContato[],
  comEmergencia: boolean,
  cab: Cabecalho,
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Lista de contatos – ${cab.congregacao}`);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const largura = A4.largura - 2 * MARGEM;
  const cinza = rgb(0.4, 0.45, 0.5);

  let pagina = pdf.addPage([A4.largura, A4.altura]);
  let y = A4.altura - MARGEM;

  pagina.drawText("Lista de contatos", { x: MARGEM, y: y - 16, size: 16, font: negrito });
  y -= 32;
  pagina.drawText(seguro(normal, `${cab.congregacao} · gerada em ${cab.data}`), {
    x: MARGEM,
    y,
    size: 9,
    font: normal,
    color: cinza,
  });
  y -= 22;

  for (const p of pessoas) {
    const nome = seguro(negrito, p.nome);
    const linhas = linhasPessoa(p, comEmergencia);
    const texto = (linhas.length > 0 ? linhas : ["Sem contatos cadastrados"]).flatMap((l) =>
      quebrar(normal, 9.5, seguro(normal, l), largura),
    );
    const altura = 15 + texto.length * 13 + 12;

    if (y - altura < MARGEM) {
      pagina = pdf.addPage([A4.largura, A4.altura]);
      y = A4.altura - MARGEM;
    }

    pagina.drawText(nome, { x: MARGEM, y: y - 11, size: 11, font: negrito });
    if (p.grupo) {
      pagina.drawText(seguro(normal, p.grupo), {
        x: MARGEM + negrito.widthOfTextAtSize(nome, 11) + 8,
        y: y - 11,
        size: 8,
        font: normal,
        color: cinza,
      });
    }
    y -= 15;
    for (const l of texto) {
      y -= 13;
      pagina.drawText(l, { x: MARGEM, y: y + 3, size: 9.5, font: normal, color: rgb(0.15, 0.17, 0.2) });
    }
    y -= 6;
    pagina.drawLine({
      start: { x: MARGEM, y },
      end: { x: A4.largura - MARGEM, y },
      thickness: 0.5,
      color: rgb(0.88, 0.9, 0.92),
    });
    y -= 10;
  }

  const paginas = pdf.getPages();
  paginas.forEach((pg, i) => {
    const rotulo = `Página ${i + 1} de ${paginas.length}`;
    pg.drawText(seguro(normal, rotulo), {
      x: A4.largura - MARGEM - normal.widthOfTextAtSize(rotulo, 8),
      y: MARGEM / 2,
      size: 8,
      font: normal,
      color: cinza,
    });
  });

  return new Uint8Array(await pdf.save());
}

// --- Tabela (CSV) -------------------------------------------------------------

/** Uma linha por pessoa; mesmo padrão do CSV dos registros (Excel em português). */
export function gerarCsvContatos(pessoas: PessoaContato[], comEmergencia: boolean): string {
  const cabecalho = ["Nome", "Grupo", "Telefone", "Endereço", "Bairro", "Cidade", "UF", "CEP"];
  if (comEmergencia) {
    cabecalho.push(
      "Emergência - nome",
      "Emergência - telefone",
      "Emergência - parentesco",
      "Emergência - Testemunha de Jeová",
    );
  }
  const linhas = [cabecalho.map(campo).join(SEPARADOR)];
  for (const p of pessoas) {
    const c = p.contato;
    const rua = [[c?.logradouro, c?.numero].filter(Boolean).join(", "), c?.complemento]
      .filter(Boolean)
      .join(" – ");
    const valores = [p.nome, p.grupo, c?.telefone, rua, c?.bairro, c?.cidade, c?.uf, c?.cep];
    if (comEmergencia) {
      const tem = temEmergencia(c);
      valores.push(
        c?.emergencia_nome,
        c?.emergencia_telefone,
        c?.emergencia_parentesco,
        tem ? (c.emergencia_testemunha ? "Sim" : "Não") : "",
      );
    }
    linhas.push(valores.map((v) => campo(v ?? "")).join(SEPARADOR));
  }
  return "﻿" + linhas.join("\r\n") + "\r\n";
}

// --- Word (.docx) -------------------------------------------------------------

const xml = (t: string) =>
  t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Caracteres de controle não são válidos em XML.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

type Trecho = { texto: string; negrito?: boolean; tamanho?: number; cor?: string };

/**
 * Parágrafo com trechos; `depois` = espaço após, em vigésimos de ponto;
 * `juntoDoProximo` impede a quebra de página antes do parágrafo seguinte.
 */
function paragrafo(trechos: Trecho[], depois = 0, juntoDoProximo = false): string {
  const runs = trechos
    .map(({ texto, negrito, tamanho, cor }) => {
      const props = [
        negrito ? "<w:b/>" : "",
        cor ? `<w:color w:val="${cor}"/>` : "",
        tamanho ? `<w:sz w:val="${tamanho * 2}"/>` : "",
      ].join("");
      return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(texto)}</w:t></w:r>`;
    })
    .join("");
  const manter = juntoDoProximo ? "<w:keepNext/>" : "";
  return `<w:p><w:pPr>${manter}<w:spacing w:before="0" w:after="${depois}"/></w:pPr>${runs}</w:p>`;
}

export function gerarDocxContatos(
  pessoas: PessoaContato[],
  comEmergencia: boolean,
  cab: Cabecalho,
): Uint8Array<ArrayBuffer> {
  const corpo: string[] = [
    paragrafo([{ texto: "Lista de contatos", negrito: true, tamanho: 16 }], 60),
    paragrafo([{ texto: `${cab.congregacao} · gerada em ${cab.data}`, tamanho: 9, cor: "64748B" }], 240),
  ];

  for (const p of pessoas) {
    const nome: Trecho[] = [{ texto: p.nome, negrito: true, tamanho: 11 }];
    if (p.grupo) nome.push({ texto: `   ${p.grupo}`, tamanho: 8, cor: "94A3B8" });
    // O bloco de cada pessoa não se divide entre páginas.
    corpo.push(paragrafo(nome, 40, true));

    const c = p.contato;
    const linhas: Trecho[][] = [];
    if (c?.telefone) linhas.push([{ texto: `Tel.: ${c.telefone}` }]);
    for (const l of linhasEndereco(c)) linhas.push([{ texto: l }]);
    if (comEmergencia && temEmergencia(c)) {
      linhas.push([{ texto: "Emergência: ", negrito: true }, { texto: linhaEmergencia(c) }]);
    }
    if (linhas.length === 0) linhas.push([{ texto: "Sem contatos cadastrados", cor: "94A3B8" }]);
    linhas.forEach((l, i) => {
      const ultima = i === linhas.length - 1;
      corpo.push(paragrafo(l.map((t) => ({ tamanho: 10, ...t })), ultima ? 200 : 20, !ultima));
    });
  }

  const documento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${corpo.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`;

  return zip([
    {
      nome: "[Content_Types].xml",
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    },
    {
      nome: "_rels/.rels",
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    {
      nome: "word/_rels/document.xml.rels",
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { nome: "word/document.xml", conteudo: documento },
    { nome: "word/styles.xml", conteudo: estilos },
  ]);
}
