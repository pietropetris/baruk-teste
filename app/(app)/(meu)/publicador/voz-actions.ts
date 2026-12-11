"use server";

import {
  ErroInterpretacao,
  interpretarRelatorio,
  relatorioFaladoDisponivel,
  type InterpretacaoRelatorio,
} from "@/lib/ia/relatorio-falado";
import { mesesAbertos, rotuloMes } from "@/lib/mes";
import { getPessoa } from "@/lib/pessoa";
import { servicoIntegral } from "@/lib/types";

// Relatório por voz: só interpreta o texto e devolve os campos. Quem grava é
// "Enviar relatório", depois de a pessoa conferir o formulário.

export type ResultadoVoz =
  { status: "ok"; interpretacao: InterpretacaoRelatorio } | { status: "erro"; mensagem: string };

const MAX_CARACTERES = 2000;

export async function interpretarRelatorioFalado(texto: string, mes: string): Promise<ResultadoVoz> {
  if (!relatorioFaladoDisponivel())
    return {
      status: "erro",
      mensagem: "O relatório por voz não está configurado.",
    };
  const fala = typeof texto === "string" ? texto.trim() : "";
  if (!fala) return { status: "erro", mensagem: "Não entendi nada. Fale de novo." };
  if (fala.length > MAX_CARACTERES)
    return {
      status: "erro",
      mensagem: "A fala ficou longa demais. Tente resumir.",
    };

  const [anterior, atual] = mesesAbertos();
  if (mes !== anterior && mes !== atual) return { status: "erro", mensagem: "Mês inválido." };

  const { pessoa } = await getPessoa();
  if (!pessoa) return { status: "erro", mensagem: "Seu cadastro não está ativo." };

  try {
    const interpretacao = await interpretarRelatorio(fala, {
      servico: servicoIntegral(pessoa) ?? "publicador",
      mesFormulario: rotuloMes(mes),
      mesAnterior: rotuloMes(anterior),
      mesAtual: rotuloMes(atual),
    });
    return { status: "ok", interpretacao };
  } catch (e) {
    if (e instanceof ErroInterpretacao) return { status: "erro", mensagem: e.message };
    console.error("Erro no relatório por voz:", e);
    return {
      status: "erro",
      mensagem: "Não foi possível entender o relatório agora.",
    };
  }
}
