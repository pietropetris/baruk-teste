"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { origemDoApp } from "@/lib/acesso";
import { avisarAdministradoresExclusao } from "@/lib/notificacoes/exclusao";
import { mensagemDoBanco } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

// Pedido de exclusão de dados: o banco (migração 021) copia nome, e-mail e
// congregação de quem está logado; aqui só vão a abrangência e a mensagem.

export type ExclusaoState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
  valores?: { abrangencia: string; mensagem: string };
};

export async function solicitarExclusao(_prev: ExclusaoState, formData: FormData): Promise<ExclusaoState> {
  const abrangencia = String(formData.get("abrangencia") ?? "");
  const mensagem = String(formData.get("mensagem") ?? "").trim();
  const valores = { abrangencia, mensagem };

  if (abrangencia !== "todos" && abrangencia !== "acesso") {
    return {
      status: "erro",
      mensagem: "Escolha o que deve ser excluído.",
      valores,
    };
  }
  if (mensagem.length > 1000)
    return {
      status: "erro",
      mensagem: "A mensagem pode ter até 1000 caracteres.",
      valores,
    };
  if (formData.get("ciente") !== "1") {
    return {
      status: "erro",
      mensagem: "Confirme que leu como o pedido é tratado.",
      valores,
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("solicitar_exclusao", {
    abrangencia,
    mensagem: mensagem || null,
  });
  if (error) {
    console.error("Erro ao solicitar exclusão:", error);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível enviar o pedido."),
      valores,
    };
  }

  // E-mail ao administrador (se o SMTP estiver configurado), depois da resposta.
  const origem = await origemDoApp();
  after(() => avisarAdministradoresExclusao(origem));

  refresh();
  return {
    status: "sucesso",
    mensagem: "Pedido enviado. Você verá a resposta nesta tela.",
  };
}
