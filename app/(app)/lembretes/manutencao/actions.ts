"use server";

import { refresh } from "next/cache";
import { dataValida } from "@/lib/mes";
import { getPessoa } from "@/lib/pessoa";
import { mensagemDoBanco } from "@/lib/permissoes";

// Lembretes de manutenção do Contato de Manutenção (migração 039). O banco
// confere de novo: as policies de manutencao_lembretes só deixam o contato da
// congregação ler e mexer.

export type Valores = {
  objeto: string;
  servico: string;
  vencimento: string;
  lembrarEm: string;
};

export type ManutencaoState =
  { status: "idle" } | { status: "sucesso"; mensagem: string } | { status: "erro"; mensagem: string; valores: Valores };

const texto = (f: FormData, campo: string) => String(f.get(campo) ?? "").trim();

export async function criarManutencao(_anterior: ManutencaoState, formData: FormData): Promise<ManutencaoState> {
  const valores: Valores = {
    objeto: texto(formData, "objeto"),
    servico: texto(formData, "servico"),
    vencimento: texto(formData, "vencimento"),
    lembrarEm: texto(formData, "lembrar_em"),
  };
  const erro = (mensagem: string): ManutencaoState => ({
    status: "erro",
    mensagem,
    valores,
  });

  if (!valores.objeto || valores.objeto.length > 120) return erro("Informe o objeto ou alvo (até 120 caracteres).");
  if (!valores.servico || valores.servico.length > 200) return erro("Informe o serviço (até 200 caracteres).");
  if (!dataValida(valores.vencimento)) return erro("Informe o vencimento.");
  if (!dataValida(valores.lembrarEm)) return erro("Informe a data do lembrete.");
  if (valores.lembrarEm > valores.vencimento) return erro("O lembrete não pode ser depois do vencimento.");

  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return erro("Seu cadastro não está ativo.");
  const { error } = await supabase.from("manutencao_lembretes").insert({
    congregacao_id: pessoa.congregacao_id,
    origem: "personalizado",
    objeto: valores.objeto,
    servico: valores.servico,
    vencimento: valores.vencimento,
    lembrar_em: valores.lembrarEm,
    criado_por: pessoa.id,
  });
  if (error) {
    console.error("Erro ao criar lembrete de manutenção:", error);
    return erro(mensagemDoBanco(error, "Não foi possível salvar o lembrete."));
  }
  refresh();
  return { status: "sucesso", mensagem: "Lembrete de manutenção adicionado." };
}

export type Resultado = { ok: true } | { ok: false; mensagem: string };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function concluirManutencao(id: unknown, concluido: unknown): Promise<Resultado> {
  if (typeof id !== "string" || !ID.test(id) || typeof concluido !== "boolean") {
    return { ok: false, mensagem: "Dados inválidos." };
  }
  const { supabase } = await getPessoa();
  const { error } = await supabase
    .from("manutencao_lembretes")
    .update({ concluido_em: concluido ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) {
    console.error("Erro ao atualizar manutenção:", error);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível atualizar."),
    };
  }
  refresh();
  return { ok: true };
}

export async function excluirManutencao(id: unknown): Promise<Resultado> {
  if (typeof id !== "string" || !ID.test(id)) return { ok: false, mensagem: "Dados inválidos." };
  const { supabase } = await getPessoa();
  const { error } = await supabase.from("manutencao_lembretes").delete().eq("id", id);
  if (error) {
    console.error("Erro ao excluir manutenção:", error);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível excluir."),
    };
  }
  refresh();
  return { ok: true };
}
