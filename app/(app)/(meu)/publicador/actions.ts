"use server";

import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { inteiro } from "@/lib/formulario";
import { mesesAbertos, paraData, rotuloMes } from "@/lib/mes";
import { ehPioneiro, servicoIntegral, type TipoServico } from "@/lib/types";

export type RelatorioState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
};

export async function enviarRelatorio(_prev: RelatorioState, formData: FormData): Promise<RelatorioState> {
  const mes = String(formData.get("mes") ?? "");
  const estudos = inteiro(formData.get("estudos"), 999);
  const observacoes = String(formData.get("observacoes") ?? "").trim() || null;

  // Só o mês atual e o anterior podem ser enviados (o RLS garante o mesmo).
  if (!mesesAbertos().includes(mes)) {
    return {
      status: "erro",
      mensagem: "Este mês não está mais aberto para envio.",
    };
  }
  if (estudos === null) {
    return {
      status: "erro",
      mensagem: "Estudos bíblicos devem ser um número inteiro.",
    };
  }

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) {
    return { status: "erro", mensagem: "Sessão expirada. Entre novamente." };
  }

  // A pessoa ligada ao login. Pioneiro regular vem do cadastro, nunca do formulário.
  const { data: pessoa, error: erroPessoa } = await supabase
    .from("pessoas")
    .select("id, pioneiro_regular, pioneiro_especial, missionario_campo")
    .eq("usuario_id", userId)
    .eq("ativo", true)
    .maybeSingle<{
      id: string;
      pioneiro_regular: boolean;
      pioneiro_especial: boolean;
      missionario_campo: boolean;
    }>();

  if (erroPessoa || !pessoa) {
    console.error("Erro ao carregar cadastro para o relatório:", erroPessoa);
    return {
      status: "erro",
      mensagem: "Seu cadastro não foi encontrado. Fale com o secretário.",
    };
  }

  // Serviço de tempo integral vem do cadastro; senão, PA se marcado.
  const tipo: TipoServico =
    servicoIntegral(pessoa) ?? (formData.get("auxiliar") === "on" ? "pioneiro_auxiliar" : "publicador");

  let horas = 0;
  let abono = 0;
  let participou: boolean;

  if (ehPioneiro(tipo)) {
    const valor = inteiro(formData.get("horas"), 744);
    if (valor === null) {
      return {
        status: "erro",
        mensagem: "Horas devem ser um número inteiro entre 0 e 744.",
      };
    }
    // Abono (LDC) é só de pioneiros regulares.
    const valorAbono = tipo === "pioneiro_regular" ? inteiro(formData.get("horas_abono"), 744) : 0;
    if (valorAbono === null) {
      return {
        status: "erro",
        mensagem: "O abono deve ser um número inteiro de horas.",
      };
    }
    horas = valor;
    abono = valorAbono;
    participou = horas > 0;
  } else {
    participou = formData.get("participou") === "on";
  }

  const { error } = await supabase.from("relatorios").upsert(
    {
      // congregacao_id é preenchido pelo banco a partir da pessoa.
      publicador_id: pessoa.id,
      mes: paraData(mes),
      tipo_servico: tipo,
      horas,
      horas_abono: abono,
      estudos,
      participou_ministerio: participou,
      observacoes,
      enviado_em: new Date().toISOString(),
    },
    { onConflict: "publicador_id,mes" },
  );

  if (error) {
    console.error("Erro ao enviar relatório:", error);
    return {
      status: "erro",
      mensagem: "Não foi possível enviar. Tente novamente.",
    };
  }

  refresh();
  return {
    status: "sucesso",
    mensagem: `Relatório de ${rotuloMes(mes)} enviado com sucesso!`,
  };
}
