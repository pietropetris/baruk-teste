import "server-only";
import type { z } from "zod";
import { esquemaInterpretacao, type Comando, type Destino, type Interpretacao } from "@/lib/comandos/catalogo";
import { configIA } from "./config";
import { ErroIA, gerarObjeto } from "./provedor";

// Interpretação dos pedidos do assistente de voz (microfone flutuante): texto
// falado + comandos permitidos ao papel logado + data de hoje → comando e
// dados, ou uma pergunta curta. Não recebe a lista de pessoas nem números da
// congregação: nomes e datas são resolvidos no código (lib/comandos/resolver.ts).

export function assistenteDisponivel(): boolean {
  return configIA() !== null;
}

export type ContextoInterpretacao = {
  comandos: Comando[];
  destinos: Destino[];
  /** "AAAA-MM-DD", no horário de Brasília. */
  hoje: string;
  /** Ex.: "terça-feira". */
  diaDaSemana: string;
  mesAnterior: string;
  mesAtual: string;
  /** Início do ano de serviço atual (2026 = set/2026 a ago/2027). */
  anoServicoAtual: number;
  /** Pergunta anterior do assistente, quando a fala é uma resposta. */
  anterior?: { fala: string; pergunta: string };
};

const INSTRUCOES = `Você é o assistente de voz do Baruk, app de uma congregação das Testemunhas de Jeová. Recebe o que a pessoa falou (texto transcrito do microfone, pode ter erros de transcrição, falta de pontuação e números por extenso) e escolhe UM comando da lista, preenchendo os campos dele.

Regras:
- Use só os comandos e destinos listados (são os que esta pessoa pode usar). Se pedir algo fora da lista ou que o app não faz, use "nenhum" e explique em "pergunta", curto (ex.: "Isso eu ainda não sei fazer. Posso abrir uma tela, registrar horas…").
- Se faltar algo essencial e não der para deduzir (ex.: lançar assistência sem o número), use "nenhum" e faça UMA pergunta curta em "pergunta". Não pergunte o que tem padrão: data não falada em registrar horas = hoje; mês, reunião e ano de serviço não falados ficam null/"nao_mencionado".
- Campos que não são do comando escolhido ficam null. "pergunta" fica null quando há comando.
- Não invente nem corrija nomes de pessoas: copie o nome como foi falado.
- Datas: calcule a partir de hoje. "Domingo" ou "sábado" sem mais nada = o último que já passou (ou hoje). Nunca devolva data futura para algo que já aconteceu.
- Ano de serviço vai de setembro a agosto e é identificado pelo ano em que começa. "Este ano de serviço" = o atual; "ano passado" / "ano de serviço passado" = o anterior; "2025-2026" = 2025.
- Números por extenso viram números ("oitenta e cinco" = 85).
- Ignore cumprimentos, hesitações e palavras de chamada ("Baruk", "por favor").
- Pedido de relatório mensal com dados ("participei, dois estudos") é "fazer_relatorio" (o app lê os detalhes depois); "registrar horas" é o diário do dia a dia.`;

export class ErroComando extends Error {}

export async function interpretarComandoFalado(fala: string, ctx: ContextoInterpretacao): Promise<Interpretacao> {
  const config = configIA();
  if (!config) throw new ErroComando("O assistente de voz não está configurado.");

  const esquema = esquemaInterpretacao(ctx.comandos, ctx.destinos) as unknown as z.ZodType<Interpretacao>;
  const comandos = ctx.comandos.map((c) => `- ${c.id}: ${c.descricao}`).join("\n");
  const destinos = ctx.destinos.map((d) => `- ${d.id}: ${d.rotulo} (${d.descricao})`).join("\n");
  const conversa = ctx.anterior
    ? `Pedido anterior: "${ctx.anterior.fala}"\nVocê perguntou: "${ctx.anterior.pergunta}"\nResposta da pessoa (junte com o pedido anterior):\n`
    : "O que a pessoa falou:\n";

  const pedido = `Hoje é ${ctx.diaDaSemana}, ${ctx.hoje}. Mês anterior: ${ctx.mesAnterior}; mês atual: ${ctx.mesAtual}. Ano de serviço atual: ${ctx.anoServicoAtual} (setembro de ${ctx.anoServicoAtual} a agosto de ${ctx.anoServicoAtual + 1}).

Comandos:
${comandos}
- nenhum: não dá para atender ou falta informação (use "pergunta").

Destinos de ir_para:
${destinos}

${conversa}"""
${fala}
"""`;

  const pedir = (modelo: string) => gerarObjeto(config, { modelo, instrucoes: INSTRUCOES, texto: pedido, esquema });

  try {
    const resposta =
      (await pedir(config.modeloPrincipal)) ?? (config.modeloReserva ? await pedir(config.modeloReserva) : null);
    if (!resposta) throw new ErroComando("Não entendi o pedido. Tente falar de outro jeito.");
    return resposta;
  } catch (e) {
    if (e instanceof ErroIA) throw new ErroComando(e.message);
    throw e;
  }
}
