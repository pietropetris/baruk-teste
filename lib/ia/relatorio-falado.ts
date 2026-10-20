import "server-only";
import { z } from "zod";
import { configIA } from "./config";
import { ErroIA, gerarObjeto } from "./provedor";

// Interpretação do relatório mensal falado (microfone em Meu relatório). O
// navegador transcreve a fala; aqui a IA tira do texto participação, horas,
// estudos e observações. Módulo opcional (só com a IA configurada). Nada é
// enviado sem a pessoa conferir o formulário.

export function relatorioFaladoDisponivel(): boolean {
  return configIA() !== null;
}

const Interpretacao = z.object({
  /** De qual mês a pessoa falou, se disse. */
  mes: z.enum(["anterior", "atual", "outro", "nao_mencionado"]),
  participou: z.enum(["sim", "nao", "nao_mencionado"]),
  /** Horas de campo como faladas (pode ter fração: "duas e meia" = 2.5); null = não falou. */
  horas: z.number().nullable(),
  /** Horas de LDC / construção (abono), se falou; null = não falou. */
  horas_ldc: z.number().nullable(),
  estudos: z.number().int().nullable(),
  /** Disse que foi (ou não foi) pioneiro auxiliar. */
  pioneiro_auxiliar: z.enum(["sim", "nao", "nao_mencionado"]),
  /** Observação para o secretário, em 1ª pessoa, curta; null = nada a observar. */
  observacoes: z.string().nullable(),
  /** O que ficou ambíguo, para a pessoa conferir. */
  duvidas: z.array(z.string()),
});

export type InterpretacaoRelatorio = z.infer<typeof Interpretacao>;

export type ContextoRelatorio = {
  /** "publicador" (marca participação; horas só como pioneiro auxiliar) ou o serviço de tempo integral. */
  servico: "publicador" | "pioneiro_regular" | "pioneiro_especial" | "missionario_campo";
  /** Mês do formulário aberto, ex.: "setembro de 2026". */
  mesFormulario: string;
  mesAnterior: string;
  mesAtual: string;
};

const INSTRUCOES = `Você ajuda uma Testemunha de Jeová a preencher o relatório mensal de serviço de campo a partir do que ela falou (texto transcrito do microfone, que pode ter erros de transcrição, falta de pontuação e números por extenso).

Extraia somente:
- "participou": se participou de alguma forma do ministério no mês ("saí no campo", "preguei", "fiz revisitas", "dei estudo", "participei"). Se informou horas ou estudos, participou = "sim". "Não consegui sair", "não participei", "fiquei sem pregar" = "nao".
- "horas": horas no ministério de campo, como número. "Duas horas e meia" = 2.5; "doze horas" = 12; "uma hora e quinze" = 1.25. null se não falou de horas.
- "horas_ldc": horas de LDC, construção, manutenção de Salão ou trabalho teocrático aprovado que a pessoa separou das horas de campo. null se não falou.
- "estudos": quantidade de estudos bíblicos DIFERENTES que dirigiu no mês ("dirigi três estudos" = 3; "nenhum estudo" = 0). null se não falou.
- "pioneiro_auxiliar": "sim" se disse que foi/está de pioneiro auxiliar; "nao" se disse que não foi; senão "nao_mencionado".
- "mes": só pelo NOME do mês ("setembro", "relatório de outubro") ou por "mês passado": "anterior" ou "atual" conforme o contexto; "outro" se citou um mês que não é nenhum dos dois. "Esse mês", "este mês" ou "no mês" sem o nome = "nao_mencionado" (a pessoa se refere ao mês que está relatando).
- "observacoes": tudo o que for um comentário para o secretário, mesmo sem a palavra "observação": motivos, saúde, viagens, dificuldades, circunstâncias ("passei uma semana gripado", "não relatei antes porque fiz uma cirurgia", "estive viajando", "comecei um estudo novo com meu vizinho"). Escreva em primeira pessoa, curto e fiel ao que foi dito, com pontuação correta. Não repita ali os números de horas e estudos nem a participação. null se não houver comentário.
- "duvidas": só ambiguidades reais no que FOI falado, em frases curtas em português: número que parece mal transcrito, informações contraditórias, horas que a própria pessoa misturou com LDC. Não liste o que simplesmente não foi falado (mês, horas, estudos), nem o fato de um publicador informar horas (o app trata isso). Normalmente a lista fica vazia.

Regras:
- Não invente. O que não foi falado fica null ou "nao_mencionado".
- Ignore cumprimentos, hesitações e frases que não têm a ver com o relatório.
- Números por extenso viram números ("quinze" = 15).`;

export class ErroInterpretacao extends Error {}

/** Interpreta o texto falado; lança ErroInterpretacao com mensagem para a pessoa. */
export async function interpretarRelatorio(texto: string, contexto: ContextoRelatorio): Promise<InterpretacaoRelatorio> {
  const config = configIA();
  if (!config) throw new ErroInterpretacao("O relatório por voz não está configurado.");

  const pedido = `Contexto: a pessoa é ${rotuloServico(contexto.servico)}. O formulário aberto é o de ${contexto.mesFormulario}. Mês anterior: ${contexto.mesAnterior}; mês atual: ${contexto.mesAtual}.

O que ela falou:
"""
${texto}
"""`;

  const pedir = (modelo: string) =>
    gerarObjeto(config, { modelo, instrucoes: INSTRUCOES, texto: pedido, esquema: Interpretacao });

  try {
    const resposta =
      (await pedir(config.modeloPrincipal)) ?? (config.modeloReserva ? await pedir(config.modeloReserva) : null);
    if (!resposta) throw new ErroInterpretacao("Não foi possível entender o relatório. Tente falar de novo.");
    return resposta;
  } catch (e) {
    if (e instanceof ErroIA) throw new ErroInterpretacao(e.message);
    throw e;
  }
}

function rotuloServico(servico: ContextoRelatorio["servico"]): string {
  switch (servico) {
    case "pioneiro_regular":
      return "pioneiro regular (relata horas; pode ter horas de LDC)";
    case "pioneiro_especial":
      return "pioneiro especial (relata horas)";
    case "missionario_campo":
      return "missionário em campo (relata horas)";
    default:
      return "publicador (normalmente só marca se participou; relata horas apenas se foi pioneiro auxiliar no mês)";
  }
}
