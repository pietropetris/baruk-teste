import { FORMATO, VERSAO } from "@/lib/exportacao/json";
import { mesValido } from "@/lib/mes";
import type { Designacao, Esperanca, ServicoIntegral, Sexo } from "@/lib/types";
import {
  avisosDosAjustes,
  lerData,
  MAX_ERROS,
  normalizarObservacao,
  normalizarRelatorio,
  novosAjustes,
  UUID,
  type CadastroImportado,
  type Leitura,
  type PessoaImportada,
} from "./tipos";

// Lê o JSON exportado por outra instalação do Baruk (lib/exportacao/json.ts).

const DESIGNACOES: Designacao[] = ["publicador", "servo_ministerial", "anciao"];
const SERVICOS: ServicoIntegral[] = ["pioneiro_regular", "pioneiro_especial", "missionario_campo"];
const SEXOS: Sexo[] = ["masculino", "feminino"];
const ESPERANCAS: Esperanca[] = ["outras_ovelhas", "ungido"];

const objeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function lerJson(texto: string, mesLimite: string): Leitura {
  let doc: unknown;
  try {
    doc = JSON.parse(texto.replace(/^﻿/, ""));
  } catch {
    return { ok: false, erros: ["O arquivo não é um JSON válido."] };
  }
  if (!objeto(doc) || doc.formato !== FORMATO) {
    return { ok: false, erros: ["Este JSON não foi exportado pelo Baruk (formato desconhecido)."] };
  }
  if (typeof doc.versao !== "number" || doc.versao > VERSAO) {
    return {
      ok: false,
      erros: [`Versão do arquivo (${String(doc.versao)}) mais nova que a deste Baruk (${VERSAO}). Atualize o app.`],
    };
  }
  if (!Array.isArray(doc.pessoas) || doc.pessoas.length === 0) {
    return { ok: false, erros: ["O arquivo não tem pessoas."] };
  }

  const erros: string[] = [];
  const ajustes = novosAjustes();
  const pessoas: PessoaImportada[] = [];

  for (const [i, p] of doc.pessoas.entries()) {
    if (erros.length >= MAX_ERROS) break;
    const nome = objeto(p) && typeof p.nome === "string" ? p.nome.trim() : "";
    const quem = nome || `Pessoa ${i + 1}`;
    if (!objeto(p) || !nome) {
      erros.push(`${quem}: sem nome.`);
      continue;
    }

    const nascimento = lerData(p.data_nascimento);
    const batismo = lerData(p.data_batismo);
    if (nascimento === undefined || batismo === undefined) {
      erros.push(`${quem}: data de nascimento ou de batismo inválida.`);
      continue;
    }
    const cadastro: CadastroImportado = {
      designacao: DESIGNACOES.includes(p.designacao as Designacao) ? (p.designacao as Designacao) : "publicador",
      servico_integral: SERVICOS.includes(p.servico_integral as ServicoIntegral)
        ? (p.servico_integral as ServicoIntegral)
        : null,
      sexo: SEXOS.includes(p.sexo as Sexo) ? (p.sexo as Sexo) : null,
      esperanca: ESPERANCAS.includes(p.esperanca as Esperanca) ? (p.esperanca as Esperanca) : "outras_ovelhas",
      data_nascimento: nascimento,
      data_batismo: batismo,
    };

    const relatorios = [];
    const meses = new Set<string>();
    for (const r of Array.isArray(p.relatorios) ? p.relatorios : []) {
      if (!objeto(r)) continue;
      const resultado = normalizarRelatorio(
        {
          mes: r.mes,
          tipo: r.tipo_servico,
          horas: r.horas,
          abono: r.horas_abono,
          estudos: r.estudos,
          participou: r.participou_ministerio,
          observacoes: r.observacoes,
          enviado_em: r.enviado_em,
        },
        mesLimite,
        ajustes,
      );
      if (typeof resultado === "string") {
        erros.push(`${quem}, ${String(r.mes)}: ${resultado}.`);
        continue;
      }
      if (meses.has(resultado.mes)) {
        erros.push(`${quem}, ${resultado.mes}: mês repetido.`);
        continue;
      }
      meses.add(resultado.mes);
      relatorios.push(resultado);
    }

    const observacoes = [];
    const mesesObs = new Set<string>();
    for (const o of Array.isArray(p.observacoes_secretario) ? p.observacoes_secretario : []) {
      if (!objeto(o) || typeof o.texto !== "string" || !o.texto.trim()) continue;
      const mes = String(o.mes ?? "");
      if (!mesValido(mes) || mes > mesLimite || mesesObs.has(mes)) {
        erros.push(`${quem}, ${mes}: observação do secretário com mês inválido ou repetido.`);
        continue;
      }
      mesesObs.add(mes);
      observacoes.push({ mes, texto: normalizarObservacao(o.texto, ajustes) });
    }

    pessoas.push({
      id_origem: typeof p.id === "string" && UUID.test(p.id) ? p.id : null,
      nome,
      cadastro,
      relatorios,
      observacoes,
    });
  }

  if (erros.length > 0) return { ok: false, erros: erros.slice(0, MAX_ERROS) };

  const congregacao = objeto(doc.congregacao) ? doc.congregacao : null;
  const origem = congregacao
    ? [congregacao.nome, congregacao.id ? `nº ${String(congregacao.id)}` : null].filter(Boolean).join(", ")
    : null;

  return {
    ok: true,
    arquivo: { formato: "json", origem: origem || null, pessoas, avisos: avisosDosAjustes(ajustes) },
  };
}
