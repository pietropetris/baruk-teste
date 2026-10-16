import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

// Leitura da foto da folha "Relatório de Assistência às Reuniões" (S-3-T) com
// IA. Módulo opcional: só existe com ANTHROPIC_API_KEY configurada. A foto vai
// para a API da Anthropic e não é guardada; nada é salvo sem conferência.
//
// O Haiku lê primeiro (rápido e barato). Se a resposta vier inválida, recusada
// ou com alguma célula incerta, o Opus lê de novo. Testado com folhas reais:
// o Haiku acerta quase tudo e marca como incerto o que não tem certeza.

const MODELO_PRINCIPAL = "claude-haiku-5-5";
const MODELO_RESERVA = "claude-opus-5-5";
/**
 * Limite por chamada (as leituras levam de 5 a 12 s) e uma nova tentativa só.
 * Pior caso: 2 × 30 s no Haiku + 2 × 30 s no Opus = 2 min, abaixo do limite
 * do navegador (LIMITE_LEITURA_MS em leitura-foto.tsx).
 */
const TEMPO_POR_CHAMADA_MS = 30_000;
const NOVAS_TENTATIVAS = 1;

export function leituraIaDisponivel(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

const Celula = z.object({
  tipo: z.enum(["numero", "sem_reuniao", "vazio", "incerto"]),
  valor: z.number().int().nullable(),
  lido: z.string(),
});

const Leitura = z.object({
  mes_escrito: z.string().nullable(),
  semanas: z.array(
    z.object({
      semana: z.number().int(),
      meio_semana: Celula,
      fim_semana: Celula,
    }),
  ),
  avisos: z.array(z.string()),
});

export type CelulaLida = z.infer<typeof Celula>;
export type LeituraFolha = z.infer<typeof Leitura> & {
  /** O Opus precisou ler de novo (a primeira leitura teve dúvidas). */
  reserva: boolean;
};

const INSTRUCOES = `Você lê a foto de uma folha "Relatório de Assistência às Reuniões" (formulário S-3-T), preenchida à mão por uma congregação.

A folha tem o mês escrito à mão no topo e uma tabela com duas linhas — "Reunião do meio da semana" e "Reunião do fim de semana" — e as colunas "1.ª semana" a "5.ª semana", seguidas de "Total" e "Média".

Leia somente as 10 células das semanas 1 a 5 das duas reuniões. Para cada célula:
- tipo "numero": um número de assistência legível; ponha-o em "valor".
- tipo "sem_reuniao": um risco, traço, barra, "X" ou texto indicando que não houve reunião.
- tipo "vazio": a célula está em branco.
- tipo "incerto": não dá para ter certeza — algarismo ambíguo, número rasurado ou rabiscado, dois números concorrendo. Ponha em "valor" o melhor palpite (ou null se não houver) e explique em "avisos".
Em "lido", transcreva o que está escrito na célula, como você o vê.

Regras:
- O número principal da célula é o grande, escrito no centro. Números pequenos escritos num canto ou fora da tabela (por exemplo, uma média calculada à mão) não são a assistência: ignore-os, mas cite-os em "avisos".
- Ignore as colunas "Total" e "Média".
- Não invente valores. Na dúvida, use "incerto".
- "mes_escrito": o mês escrito à mão, por extenso e em minúsculas (por exemplo, "junho"); null se não houver.
- Devolva sempre as 5 semanas, na ordem.
- Os "avisos" são lidos pelo secretário: escreva em português, frases curtas, citando semana e reunião.`;

export class ErroLeitura extends Error {}

type Tentativa = { leitura: z.infer<typeof Leitura> | null };

async function ler(cliente: Anthropic, modelo: string, imagem: string, tipo: "image/jpeg" | "image/png" | "image/webp"): Promise<Tentativa> {
  const resposta = await cliente.beta.messages.parse({
    model: modelo,
    max_tokens: 16000,
    system: INSTRUCOES,
    // Se o modelo recusar por filtro de segurança, a API tenta o modelo
    // de reserva definido por ela (onde houver; no Haiku, roda sozinho).
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: tipo, data: imagem } },
          { type: "text", text: "Leia esta folha." },
        ],
      },
    ],
    output_config: { format: betaZodOutputFormat(Leitura) },
  });
  if (resposta.stop_reason !== "end_turn") return { leitura: null };
  return { leitura: resposta.parsed_output ?? null };
}

const temDuvida = (l: z.infer<typeof Leitura>) =>
  l.semanas.length !== 5 ||
  l.semanas.some((s) => s.meio_semana.tipo === "incerto" || s.fim_semana.tipo === "incerto");

/** Lê a folha; devolve as 5 semanas em ordem, ou lança ErroLeitura. */
export async function lerFolhaAssistencia(
  imagem: string,
  tipo: "image/jpeg" | "image/png" | "image/webp",
): Promise<LeituraFolha> {
  const cliente = new Anthropic({ timeout: TEMPO_POR_CHAMADA_MS, maxRetries: NOVAS_TENTATIVAS });
  try {
    let { leitura } = await ler(cliente, MODELO_PRINCIPAL, imagem, tipo);
    let reserva = false;
    if (!leitura || temDuvida(leitura)) {
      const segunda = await ler(cliente, MODELO_RESERVA, imagem, tipo);
      if (segunda.leitura) {
        leitura = segunda.leitura;
        reserva = true;
      }
    }
    if (!leitura) throw new ErroLeitura("Não foi possível ler a folha. Tente uma foto mais nítida.");

    // Garante as 5 semanas, em ordem (o que faltar fica vazio).
    const vazia: CelulaLida = { tipo: "vazio", valor: null, lido: "" };
    const semanas = [1, 2, 3, 4, 5].map(
      (n) => leitura.semanas.find((s) => s.semana === n) ?? { semana: n, meio_semana: vazia, fim_semana: vazia },
    );
    return { ...leitura, semanas, reserva };
  } catch (e) {
    if (e instanceof ErroLeitura) throw e;
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      throw new ErroLeitura("A chave da IA não foi aceita. Confira ANTHROPIC_API_KEY.");
    }
    if (e instanceof Anthropic.APIConnectionTimeoutError) {
      throw new ErroLeitura("A leitura demorou demais. Tente de novo.");
    }
    if (e instanceof Anthropic.RateLimitError) {
      throw new ErroLeitura("Limite de uso da IA atingido. Tente de novo em alguns minutos.");
    }
    if (e instanceof Anthropic.BadRequestError) {
      console.error("Leitura da folha recusada pela API:", e.message);
      throw new ErroLeitura("A IA não aceitou esta imagem. Tente outra foto.");
    }
    if (e instanceof Anthropic.APIError) {
      console.error("Erro da API na leitura da folha:", e.status, e.message);
      throw new ErroLeitura("O serviço de IA está indisponível agora. Tente de novo mais tarde.");
    }
    throw e;
  }
}
