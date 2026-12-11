"use server";

import { ErroLeitura, leituraIaDisponivel, lerFolhaAssistencia, type LeituraFolha } from "@/lib/ia/folha-assistencia";
import { secretarioDaAcao } from "@/lib/permissoes";

// Leitura da foto da folha de assistência (módulo opcional de IA). Só lê e
// devolve os valores: quem grava é "Salvar mês", depois da conferência.

export type ResultadoLeitura = { status: "ok"; leitura: LeituraFolha } | { status: "erro"; mensagem: string };

const TIPOS = ["image/jpeg", "image/png", "image/webp"] as const;
/** O navegador reduz a foto antes de enviar; o limite das Server Actions é 1 MB. */
const MAX_BYTES = 950 * 1024;

export async function lerFotoAssistencia(formData: FormData): Promise<ResultadoLeitura> {
  if (!leituraIaDisponivel())
    return {
      status: "erro",
      mensagem: "A leitura por IA não está configurada.",
    };

  const ctx = await secretarioDaAcao();
  if (!ctx)
    return {
      status: "erro",
      mensagem: "Apenas o secretário pode lançar a assistência.",
    };

  const arquivo = formData.get("imagem");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { status: "erro", mensagem: "Escolha uma foto." };
  const tipo = TIPOS.find((t) => t === arquivo.type);
  if (!tipo)
    return {
      status: "erro",
      mensagem: "A foto precisa ser JPEG, PNG ou WebP.",
    };
  if (arquivo.size > MAX_BYTES)
    return {
      status: "erro",
      mensagem: "A foto ficou grande demais. Tente outra.",
    };

  try {
    const imagem = Buffer.from(await arquivo.arrayBuffer()).toString("base64");
    return { status: "ok", leitura: await lerFolhaAssistencia(imagem, tipo) };
  } catch (e) {
    if (e instanceof ErroLeitura) return { status: "erro", mensagem: e.message };
    console.error("Erro na leitura da folha:", e);
    return { status: "erro", mensagem: "Não foi possível ler a folha agora." };
  }
}
