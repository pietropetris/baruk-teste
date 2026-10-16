import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { APICallError, generateText, Output, type LanguageModel } from "ai";
import type { z } from "zod";
import type { ConfigIA } from "./config";

// Camada de provedor de IA: todo módulo de IA do Baruk passa por aqui (nunca
// chama a biblioteca de um provedor diretamente). O Claude usa a biblioteca
// oficial da Anthropic (reserva de recusa da API, erros tipados); OpenAI,
// Gemini e serviços compatíveis usam a AI SDK (pacote "ai").

/** Limite por chamada e uma nova tentativa só (pior caso ≈ 2 × o limite). */
const TEMPO_POR_CHAMADA_MS = 30_000;
const NOVAS_TENTATIVAS = 1;

export type MotivoErroIA = "chave" | "limite" | "tempo" | "recusa" | "indisponivel";

/** Erro de IA já classificado, para a tela mostrar uma mensagem clara. */
export class ErroIA extends Error {
  constructor(
    readonly motivo: MotivoErroIA,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

export type TipoImagem = "image/jpeg" | "image/png" | "image/webp";

export type PedidoImagem<T> = {
  modelo: string;
  instrucoes: string;
  /** Imagem em base64. */
  imagem: string;
  tipo: TipoImagem;
  texto: string;
  esquema: z.ZodType<T>;
};

/**
 * Pede ao modelo uma resposta no formato do esquema a partir de uma imagem.
 * Devolve null quando a resposta não veio completa ou não segue o esquema
 * (quem chama decide se tenta outro modelo); erros de serviço viram ErroIA.
 */
export async function gerarObjetoComImagem<T>(config: ConfigIA, pedido: PedidoImagem<T>): Promise<T | null> {
  return config.provedor === "anthropic" ? viaAnthropic(config, pedido) : viaAiSdk(config, pedido);
}

async function viaAnthropic<T>(config: ConfigIA, p: PedidoImagem<T>): Promise<T | null> {
  const cliente = new Anthropic({ apiKey: config.chave, timeout: TEMPO_POR_CHAMADA_MS, maxRetries: NOVAS_TENTATIVAS });
  try {
    const resposta = await cliente.beta.messages.parse({
      model: p.modelo,
      max_tokens: 16000,
      system: p.instrucoes,
      // Se o modelo recusar por filtro de segurança, a API tenta o modelo de
      // reserva definido por ela (onde houver; nos outros, roda sozinho).
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: p.tipo, data: p.imagem } },
            { type: "text", text: p.texto },
          ],
        },
      ],
      output_config: { format: betaZodOutputFormat(p.esquema) },
    });
    if (resposta.stop_reason !== "end_turn") return null;
    return (resposta.parsed_output as T | null) ?? null;
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw erroTempo();
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw erroChave();
    if (e instanceof Anthropic.RateLimitError) throw erroLimite();
    if (e instanceof Anthropic.BadRequestError) {
      console.error("[IA] Pedido recusado pela Anthropic:", e.message);
      throw erroRecusa();
    }
    if (e instanceof Anthropic.APIError) {
      console.error("[IA] Erro da Anthropic:", e.status, e.message);
      throw erroIndisponivel();
    }
    throw e;
  }
}

function modeloAiSdk(config: ConfigIA, modelo: string): LanguageModel {
  switch (config.provedor) {
    case "openai":
      return createOpenAI({ apiKey: config.chave })(modelo);
    case "google":
      return createGoogle({ apiKey: config.chave })(modelo);
    case "compativel":
      return createOpenAICompatible({
        name: "compativel",
        baseURL: config.urlBase!,
        apiKey: config.chave,
        supportsStructuredOutputs: true,
      })(modelo);
    default:
      throw new Error(`Provedor sem AI SDK: ${config.provedor}`);
  }
}

async function viaAiSdk<T>(config: ConfigIA, p: PedidoImagem<T>): Promise<T | null> {
  try {
    const resultado = await generateText({
      model: modeloAiSdk(config, p.modelo),
      system: p.instrucoes,
      maxRetries: NOVAS_TENTATIVAS,
      timeout: TEMPO_POR_CHAMADA_MS * (NOVAS_TENTATIVAS + 1),
      output: Output.object({ schema: p.esquema }),
      messages: [
        {
          role: "user",
          content: [
            { type: "file", mediaType: p.tipo, data: p.imagem },
            { type: "text", text: p.texto },
          ],
        },
      ],
    });
    return resultado.output;
  } catch (e) {
    // Depois das novas tentativas, a AI SDK embrulha o último erro.
    const erro = (e as { lastError?: unknown }).lastError ?? e;
    if (erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError")) throw erroTempo();
    if (APICallError.isInstance(erro)) {
      const status = erro.statusCode;
      if (status === 401 || status === 403) throw erroChave();
      if (status === 429) throw erroLimite();
      if (status === 400) {
        console.error("[IA] Pedido recusado pelo provedor:", erro.message);
        throw erroRecusa();
      }
      console.error("[IA] Erro do provedor:", status, erro.message);
      throw erroIndisponivel();
    }
    // Resposta fora do esquema ou incompleta: quem chama pode tentar outro modelo.
    if (erro instanceof Error && /NoObjectGenerated|NoOutputGenerated/.test(erro.name)) return null;
    throw e;
  }
}

const erroTempo = () => new ErroIA("tempo", "A IA demorou demais para responder. Tente de novo.");
const erroChave = () => new ErroIA("chave", "A chave da IA não foi aceita. Confira a configuração da IA.");
const erroLimite = () => new ErroIA("limite", "Limite de uso da IA atingido. Tente de novo em alguns minutos.");
const erroRecusa = () => new ErroIA("recusa", "A IA não aceitou esta imagem. Tente outra foto.");
const erroIndisponivel = () => new ErroIA("indisponivel", "O serviço de IA está indisponível agora. Tente mais tarde.");
