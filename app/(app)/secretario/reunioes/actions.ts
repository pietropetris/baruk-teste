"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { REUNIOES, SEMANAS, type Reuniao } from "@/lib/assistencia";
import { mesAtual, mesValido, paraData, rotuloMesTitulo } from "@/lib/mes";
import { mensagemDoBanco, secretarioDaAcao } from "@/lib/permissoes";
import { COOKIE_MEDIAS_ANUAIS, lerMediasAnuais, type MediasAnuais } from "./medias-anuais";
import { modeloS88Valido } from "@/lib/s88/gerar";
import { paraBytea } from "./modelo";

// Lançamento da assistência às reuniões de um mês: para cada reunião e
// semana, um número, uma nota (não houve reunião) ou nada (semana vazia).

export type Celula = { modo: "numero" | "nota"; valor: string };
export type ValoresMes = Record<`${Reuniao}_${number}`, Celula>;

export type AssistenciaState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
  /** Valores enviados, para o formulário não perder o que foi digitado em caso de erro. */
  valores?: ValoresMes;
};

const ROTULO = Object.fromEntries(REUNIOES.map((r) => [r.valor, r.rotulo])) as Record<Reuniao, string>;

export async function salvarAssistencias(_prev: AssistenciaState, formData: FormData): Promise<AssistenciaState> {
  const mes = String(formData.get("mes") ?? "");
  const valores = {} as ValoresMes;
  for (const { valor: reuniao } of REUNIOES) {
    for (const semana of SEMANAS) {
      const chave = `${reuniao}_${semana}` as const;
      valores[chave] = {
        modo: formData.get(`modo_${chave}`) === "nota" ? "nota" : "numero",
        valor: String(formData.get(`valor_${chave}`) ?? "")
          .trim()
          .replace(/\s+/g, " "),
      };
    }
  }
  const falha = (mensagem: string): AssistenciaState => ({
    status: "erro",
    mensagem,
    valores,
  });

  if (!mesValido(mes) || mes > mesAtual()) return falha("Mês inválido.");

  const linhas: {
    reuniao: Reuniao;
    semana: number;
    assistencia: number | null;
    nota: string | null;
  }[] = [];
  const vazias: Record<Reuniao, number[]> = { meio_semana: [], fim_semana: [] };

  for (const { valor: reuniao } of REUNIOES) {
    for (const semana of SEMANAS) {
      const { modo, valor } = valores[`${reuniao}_${semana}`];
      const onde = `${ROTULO[reuniao]}, semana ${semana}`;
      if (valor === "") {
        vazias[reuniao].push(semana);
      } else if (modo === "nota") {
        if (valor.length > 100) return falha(`${onde}: a nota pode ter no máximo 100 caracteres.`);
        linhas.push({ reuniao, semana, assistencia: null, nota: valor });
      } else {
        if (!/^\d+$/.test(valor) || Number(valor) > 9999) {
          return falha(`${onde}: a assistência deve ser um número inteiro.`);
        }
        linhas.push({
          reuniao,
          semana,
          assistencia: Number(valor),
          nota: null,
        });
      }
    }
  }

  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário pode lançar a assistência.");
  const { supabase, pessoa } = ctx;
  const congregacao_id = pessoa.congregacao_id;

  if (linhas.length > 0) {
    const { error } = await supabase.from("assistencias").upsert(
      linhas.map((l) => ({ ...l, congregacao_id, mes: paraData(mes) })),
      { onConflict: "congregacao_id,mes,reuniao,semana" },
    );
    if (error) {
      console.error("Erro ao salvar assistência:", error);
      return falha(mensagemDoBanco(error, "Não foi possível salvar a assistência."));
    }
  }

  // Semanas apagadas no formulário deixam de existir.
  for (const { valor: reuniao } of REUNIOES) {
    if (vazias[reuniao].length === 0) continue;
    const { error } = await supabase
      .from("assistencias")
      .delete()
      .eq("congregacao_id", congregacao_id)
      .eq("mes", paraData(mes))
      .eq("reuniao", reuniao)
      .in("semana", vazias[reuniao]);
    if (error) {
      console.error("Erro ao limpar semanas:", error);
      return falha(mensagemDoBanco(error, "Não foi possível salvar a assistência."));
    }
  }

  refresh();
  return {
    status: "sucesso",
    mensagem: `Assistência de ${rotuloMesTitulo(mes)} salva.`,
  };
}

/** Guarda neste aparelho se as médias anuais aparecem no topo (e quando). */
export async function salvarMediasAnuais(valor: MediasAnuais) {
  (await cookies()).set(COOKIE_MEDIAS_ANUAIS, lerMediasAnuais(valor), {
    path: "/secretario/reunioes",
    maxAge: 60 * 60 * 24 * 400,
    sameSite: "lax",
    httpOnly: true,
  });
  refresh();
}

/** Guarda o modelo do S-88 (PDF oficial) enviado pelo secretário. */
export async function enviarModeloS88(formData: FormData): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  const arquivo = formData.get("modelo");
  if (!(arquivo instanceof File) || arquivo.size === 0)
    return { ok: false, mensagem: "Escolha o arquivo PDF do S-88." };
  if (arquivo.size > 900 * 1024)
    return {
      ok: false,
      mensagem: "O arquivo é grande demais para um modelo do S-88.",
    };
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (!(await modeloS88Valido(bytes))) {
    return {
      ok: false,
      mensagem: "Este PDF não é o modelo preenchível do S-88 (S-88_T).",
    };
  }

  const ctx = await secretarioDaAcao();
  if (!ctx) return { ok: false, mensagem: "Apenas o secretário pode enviar o modelo." };
  const { error } = await ctx.supabase.from("modelos_formularios").upsert(
    {
      congregacao_id: ctx.pessoa.congregacao_id,
      formulario: "S-88",
      arquivo: paraBytea(bytes),
      nome_arquivo: arquivo.name.slice(0, 200),
      enviado_em: new Date().toISOString(),
    },
    { onConflict: "congregacao_id,formulario" },
  );
  if (error) {
    console.error("Erro ao salvar o modelo do S-88:", error);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível guardar o modelo."),
    };
  }
  refresh();
  return { ok: true };
}
