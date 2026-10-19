import { PDFDocument, PDFTextField } from "pdf-lib";
import { resumoDoAno, resumoDoMes, type Assistencia, type Reuniao } from "@/lib/assistencia";
import { mesesDoAnoDeServico, rotuloAnoDeServico } from "@/lib/mes";

// Preenche o Registro da Assistência às Reuniões da Congregação (S-88) a
// partir do modelo oficial que cada congregação envia (tabela
// modelos_formularios; o repositório não leva o formulário).
//
// Campos do modelo (formulário preenchível, uma página, dois anos de serviço):
//   quadro 1 = meio de semana, 1º ano · 2 = meio de semana, 2º ano
//   quadro 3 = fim de semana, 1º ano  · 4 = fim de semana, 2º ano
//   "Service Year_<q>" ano de serviço
//   "<q>-Meeting_<n>" quantidade de reuniões · "<q>-Attendance_<n>" assistência
//   total · "<q>-Average_<n>" média por semana (n = 1 setembro … 12 agosto)
//   "<q>-Average_Total" assistência média do ano (aqui: total ÷ reuniões do ano,
//   como na aba Reuniões).

const QUADROS: Record<Reuniao, [number, number]> = { meio_semana: [1, 2], fim_semana: [3, 4] };

/** Campos que um modelo do S-88 precisa ter (para conferir o PDF enviado). */
const CAMPOS_ESPERADOS = [1, 2, 3, 4].flatMap((q) => [
  `Service Year_${q}`,
  `${q}-Meeting_1`,
  `${q}-Attendance_12`,
  `${q}-Average_Total`,
]);

/** Confere se o PDF é um modelo do S-88 com os campos preenchíveis esperados. */
export async function modeloS88Valido(bytes: Uint8Array): Promise<boolean> {
  try {
    const doc = await PDFDocument.load(bytes);
    const nomes = new Set(doc.getForm().getFields().map((c) => c.getName()));
    return CAMPOS_ESPERADOS.every((n) => nomes.has(n));
  } catch {
    return false;
  }
}

/**
 * Gera o S-88 com até dois anos de serviço (início do ano: 2026 =
 * set/2026–ago/2027). Mês sem reunião realizada fica em branco.
 */
export async function gerarS88(modelo: Uint8Array, lista: Assistencia[], anos: [number, number | null]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(modelo);
  const form = doc.getForm();

  const preencher = (nome: string, valor: string) => {
    const campo = form.getField(nome);
    if (campo instanceof PDFTextField) campo.setText(valor);
  };

  anos.forEach((ano, coluna) => {
    if (ano === null) return;
    for (const reuniao of ["meio_semana", "fim_semana"] as const) {
      const q = QUADROS[reuniao][coluna];
      preencher(`Service Year_${q}`, rotuloAnoDeServico(ano));
      mesesDoAnoDeServico(ano).forEach((mes, i) => {
        const r = resumoDoMes(lista, mes, reuniao);
        if (r.reunioes === 0) return;
        preencher(`${q}-Meeting_${i + 1}`, String(r.reunioes));
        preencher(`${q}-Attendance_${i + 1}`, String(r.total));
        preencher(`${q}-Average_${i + 1}`, String(r.media));
      });
      const anual = resumoDoAno(lista, ano, reuniao);
      if (anual.media !== null) preencher(`${q}-Average_Total`, String(anual.media));
    }
  });

  form.updateFieldAppearances();
  form.flatten();
  return doc.save();
}
