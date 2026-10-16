import "server-only";

// Configuração da IA da instalação (variáveis de ambiente). Cada instalação
// escolhe o provedor e paga o próprio uso; sem configuração, os recursos de IA
// ficam desligados e escondidos (docs/decisoes.md).
//
//   IA_PROVEDOR            anthropic | openai | google | compativel
//                          (opcional: deduzido da única chave presente)
//   ANTHROPIC_API_KEY      chave do Claude
//   OPENAI_API_KEY         chave da OpenAI
//   GOOGLE_GENERATIVE_AI_API_KEY  chave do Gemini (Google AI Studio)
//   IA_COMPATIVEL_URL      endereço de um serviço compatível com a API da
//   IA_COMPATIVEL_CHAVE    OpenAI (OpenRouter, Groq, Ollama local…)
//   IA_MODELO_PRINCIPAL    modelo que lê primeiro (obrigatório fora do Claude)
//   IA_MODELO_RESERVA      modelo que relê quando há dúvida (opcional)

export type Provedor = "anthropic" | "openai" | "google" | "compativel";

export type ConfigIA = {
  provedor: Provedor;
  chave: string;
  modeloPrincipal: string;
  /** Relê quando a primeira leitura tem dúvida; null = sem releitura. */
  modeloReserva: string | null;
  /** Só para "compativel". */
  urlBase: string | null;
};

/** Padrões testados (lib/ia/folha-assistencia.ts). Outros provedores: informar os modelos. */
const PADRAO_ANTHROPIC = { principal: "claude-haiku-5-5", reserva: "claude-opus-5-5" };

const CHAVES: Record<Provedor, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
  compativel: "IA_COMPATIVEL_CHAVE",
};

const texto = (nome: string) => process.env[nome]?.trim() || null;

let avisado = false;
function avisar(mensagem: string) {
  if (avisado) return;
  avisado = true;
  console.warn(`[IA] ${mensagem} Recursos de IA desligados.`);
}

/** Configuração válida da IA, ou null (recursos de IA desligados). */
export function configIA(): ConfigIA | null {
  const informado = texto("IA_PROVEDOR") as Provedor | null;
  if (informado && !(informado in CHAVES)) {
    avisar(`IA_PROVEDOR "${informado}" desconhecido.`);
    return null;
  }

  // Sem IA_PROVEDOR: usa o provedor da única chave configurada.
  const comChave = (Object.keys(CHAVES) as Provedor[]).filter((p) => texto(CHAVES[p]));
  const provedor = informado ?? (comChave.length === 1 ? comChave[0] : null);
  if (!provedor) {
    if (comChave.length > 1) avisar("Há chaves de mais de um provedor; defina IA_PROVEDOR.");
    return null;
  }

  const chave = texto(CHAVES[provedor]);
  if (!chave) {
    avisar(`IA_PROVEDOR é "${provedor}", mas ${CHAVES[provedor]} não está definida.`);
    return null;
  }

  const urlBase = provedor === "compativel" ? texto("IA_COMPATIVEL_URL") : null;
  if (provedor === "compativel" && !urlBase) {
    avisar("Defina IA_COMPATIVEL_URL para o provedor compatível.");
    return null;
  }

  const principal = texto("IA_MODELO_PRINCIPAL") ?? (provedor === "anthropic" ? PADRAO_ANTHROPIC.principal : null);
  if (!principal) {
    avisar(`Defina IA_MODELO_PRINCIPAL para o provedor "${provedor}".`);
    return null;
  }
  const reserva =
    texto("IA_MODELO_RESERVA") ??
    (provedor === "anthropic" && !texto("IA_MODELO_PRINCIPAL") ? PADRAO_ANTHROPIC.reserva : null);

  return { provedor, chave, modeloPrincipal: principal, modeloReserva: reserva, urlBase };
}
