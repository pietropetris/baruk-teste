"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { mesAtual, paraData } from "@/lib/mes";
import { ehPioneiro, type Papel } from "@/lib/types";

export type RelatorioState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
};

function inteiro(valor: FormDataEntryValue | null, max: number): number | null {
  const texto = String(valor ?? "").trim();
  if (texto === "") return 0;
  if (!/^\d+$/.test(texto)) return null;
  const n = Number(texto);
  return n <= max ? n : null;
}

export async function enviarRelatorio(
  _prev: RelatorioState,
  formData: FormData,
): Promise<RelatorioState> {
  const estudos = inteiro(formData.get("estudos"), 999);
  const observacoes = String(formData.get("observacoes") ?? "").trim() || null;

  if (estudos === null) {
    return { status: "erro", mensagem: "Estudos bíblicos devem ser um número inteiro." };
  }

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) {
    return { status: "erro", mensagem: "Sessão expirada. Entre novamente." };
  }

  // O tipo de relatório vem do papel gravado no banco, nunca do formulário.
  const { data: perfil } = await supabase
    .from("perfis")
    .select("papel")
    .eq("id", userId)
    .single<{ papel: Papel }>();

  let horas = 0;
  let participou: boolean;

  if (ehPioneiro(perfil?.papel)) {
    const valor = inteiro(formData.get("horas"), 744);
    if (valor === null) {
      return { status: "erro", mensagem: "Horas devem ser um número inteiro entre 0 e 744." };
    }
    horas = valor;
    participou = horas > 0;
  } else {
    participou = formData.get("participou") === "on";
  }

  // O mês é sempre definido no servidor: só é possível enviar o mês atual.
  const { error } = await supabase.from("relatorios").upsert(
    {
      publicador_id: userId,
      mes: paraData(mesAtual()),
      horas,
      estudos,
      participou_ministerio: participou,
      observacoes,
      enviado_em: new Date().toISOString(),
    },
    { onConflict: "publicador_id,mes" },
  );

  if (error) {
    console.error("Erro ao enviar relatório:", error);
    return { status: "erro", mensagem: "Não foi possível enviar. Tente novamente." };
  }

  refresh();
  return { status: "sucesso", mensagem: "Relatório enviado com sucesso!" };
}
