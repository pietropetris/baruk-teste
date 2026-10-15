import { anoDeServico, rotuloAnoDeServico } from "@/lib/mes";
import { ehPioneiro, ROTULO_SERVICO } from "@/lib/types";
import type { DadosExportacao } from "./dados";

// Registros de Publicador em CSV, uma linha por pessoa e mês com relatório ou
// observação do secretário. Feito para abrir direto no Excel em português:
// UTF-8 com BOM (acentos), separador ";" e quebras de linha CRLF. Ano e mês
// ficam em colunas numéricas separadas (o Excel converteria "2026-10" em data).

export const SEPARADOR = ";";

export const CABECALHO = [
  "ID da pessoa",
  "Nome",
  "Ano de serviço",
  "Ano",
  "Mês",
  "Tipo de serviço",
  "Participou",
  "Horas",
  "Horas LDC",
  "Estudos",
  "Observações do publicador",
  "Observações do secretário",
];

/**
 * Escapa um campo. Textos que começam com = + - @ ganham um apóstrofo na
 * frente para o Excel não os executar como fórmula (injeção de CSV); o
 * importador (lib/importacao/csv.ts) o remove.
 */
export function campo(valor: string | number): string {
  if (typeof valor === "number") return String(valor);
  let texto = valor;
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  if (/[";\r\n]/.test(texto) || texto !== texto.trim()) {
    texto = `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

export function gerarCsv({ pessoas }: DadosExportacao): string {
  const linhas = [CABECALHO.map(campo).join(SEPARADOR)];

  for (const p of pessoas) {
    const meses = [...new Set([...p.relatorios.map((r) => r.mes), ...p.observacoes.keys()])].sort();
    for (const mes of meses) {
      const r = p.relatorios.find((x) => x.mes === mes);
      const [ano, m] = mes.split("-").map(Number);
      const pioneiro = r ? ehPioneiro(r.tipo_servico) : false;
      linhas.push(
        [
          campo(p.id),
          campo(p.nome),
          campo(rotuloAnoDeServico(anoDeServico(mes))),
          ano,
          m,
          campo(r ? ROTULO_SERVICO[r.tipo_servico] : ""),
          campo(r ? (r.participou_ministerio ? "Sim" : "Não") : ""),
          r && pioneiro ? r.horas : "",
          r && r.horas_abono > 0 ? r.horas_abono : "",
          r ? r.estudos : "",
          campo(r?.observacoes ?? ""),
          campo(p.observacoes.get(mes) ?? ""),
        ].join(SEPARADOR),
      );
    }
  }

  return "﻿" + linhas.join("\r\n") + "\r\n";
}

/** Modelo para importação: cabeçalho e linhas de exemplo (ID pode ficar vazio). */
export function modeloCsv(): string {
  const linhas = [
    CABECALHO.map(campo).join(SEPARADOR),
    ["", "Maria Exemplo", "2025–2026", 2025, 9, "Publicador", "Sim", "", "", 1, "", ""].join(SEPARADOR),
    ["", "João Exemplo", "2025–2026", 2025, 9, "Pioneiro regular", "Sim", 50, 5, 2, "", "Mudou-se em outubro."].join(
      SEPARADOR,
    ),
  ];
  return "﻿" + linhas.join("\r\n") + "\r\n";
}
