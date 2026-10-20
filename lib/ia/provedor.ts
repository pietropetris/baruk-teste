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

export type PedidoObjeto<T> = {
  modelo: string;
  instrucoes: string;
  texto: string;
  esquema: z.ZodType<T>;
  /** Imagem em base64, quando o pedido inclui uma (ex.: foto da folha). */
  imagem?: { dados: string; tipo: TipoImagem };
};

export type PedidoImagem<T> = Omit<PedidoObjeto<T>, "imagem"> & {
  /** Imagem em base64. */
  imagem: string;
  tipo: TipoImagem;
};

/**
 * Pede ao modelo uma resposta no formato do esquema (a partir de texto e,
 * opcionalmente, uma imagem). Devolve null quando a resposta não veio completa
 * ou não segue o esquema (quem chama decide se tenta outro modelo); erros de
 * serviço viram ErroIA.
 */
export async function gerarObjeto<T>(config: ConfigIA, pedido: PedidoObjeto<T>): Promise<T | null> {
  return config.provedor === "anthropic" ? viaAnthropic(config, pedido) : viaAiSdk(config, pedido);
}

/** Atalho para pedidos com uma imagem. */
export async function gerarObjetoComImagem<T>(config: ConfigIA, { imagem, tipo, ...resto }: PedidoImagem<T>): Promise<T | null> {
  return gerarObjeto(config, { ...resto, imagem: { dados: imagem, tipo } });
}

async function viaAnthropic<T>(config: ConfigIA, p: PedidoObjeto<T>): Promise<T | null> {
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
            ...(p.imagem
              ? [{ type: "image" as const, source: { type: "base64" as const, media_type: p.imagem.tipo, data: p.imagem.dados } }]
              : []),
            { type: "text" as const, text: p.texto },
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
      throw erroRecusa(p);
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

async function viaAiSdk<T>(config: ConfigIA, p: PedidoObjeto<T>): Promise<T | null> {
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
            ...(p.imagem ? [{ type: "file" as const, mediaType: p.imagem.tipo, data: p.imagem.dados }] : []),
            { type: "text" as const, text: p.texto },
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
        throw erroRecusa(p);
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
const erroRecusa = (p: PedidoObjeto<unknown>) =>
  new ErroIA("recusa", p.imagem ? "A IA não aceitou esta imagem. Tente outra foto." : "A IA não aceitou este pedido.");
const erroIndisponivel = () => new ErroIA("indisponivel", "O serviço de IA está indisponível agora. Tente mais tarde.");
