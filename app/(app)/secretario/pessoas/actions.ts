"use server";

import { redirect } from "next/navigation";
import { mensagemDoBanco, secretarioDaAcao } from "@/lib/permissoes";
import type { Designacao, Esperanca, ServicoIntegral, Sexo } from "@/lib/types";

export type ValoresPessoa = {
  nome: string;
  designacao: Designacao;
  grupo_id: number | null;
  servico_integral: ServicoIntegral | "";
  sexo: Sexo | "";
  esperanca: Esperanca;
  data_nascimento: string;
  data_batismo: string;
  ativo: boolean;
};

export type PessoaState = {
  erro?: string;
  /** Valores enviados, para o formulário não perder o que foi digitado em caso de erro. */
  valores?: ValoresPessoa;
};

const DESIGNACOES: Designacao[] = ["publicador", "servo_ministerial", "anciao"];
const INTEGRAIS: ServicoIntegral[] = ["pioneiro_regular", "pioneiro_especial", "missionario_campo"];
const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Data "YYYY-MM-DD" válida e não futura; vazio vira null. */
function lerData(valor: string): string | null | undefined {
  if (valor === "") return null;
  if (!DATA.test(valor) || Number.isNaN(Date.parse(valor))) return undefined;
  return valor <= new Date().toISOString().slice(0, 10) ? valor : undefined;
}

/**
 * Cria (sem id) ou atualiza (com id) uma pessoa da congregação do secretário,
 * incluindo os dados do Registro de Publicador (S-21). Funções administrativas
 * (secretário, coordenador, SS) não passam por aqui: só o administrador as
 * define (o banco recusa alterações vindas do app).
 */
export async function salvarPessoa(
  _prev: PessoaState,
  formData: FormData,
): Promise<PessoaState> {
  const texto = (campo: string) => String(formData.get(campo) ?? "").trim();
  const id = texto("id") || null;
  const grupoTexto = texto("grupo_id");

  const valores: ValoresPessoa = {
    nome: texto("nome").replace(/\s+/g, " "),
    designacao: texto("designacao") as Designacao,
    grupo_id: grupoTexto === "" ? null : Number(grupoTexto),
    servico_integral: texto("servico_integral") as ServicoIntegral | "",
    sexo: texto("sexo") as Sexo | "",
    esperanca: (texto("esperanca") || "outras_ovelhas") as Esperanca,
    data_nascimento: texto("data_nascimento"),
    data_batismo: texto("data_batismo"),
    ativo: formData.get("ativo") === "on",
  };
  const falha = (erro: string): PessoaState => ({ erro, valores });
  const v = valores;

  if (v.nome.length < 2) return falha("Informe o nome completo.");
  if (v.nome.length > 120) return falha("O nome é longo demais.");
  if (!DESIGNACOES.includes(v.designacao)) return falha("Escolha a designação.");
  if (v.grupo_id !== null && !Number.isInteger(v.grupo_id)) return falha("Grupo inválido.");
  if (v.servico_integral !== "" && !INTEGRAIS.includes(v.servico_integral)) {
    return falha("Serviço de tempo integral inválido.");
  }
  if (v.sexo !== "masculino" && v.sexo !== "feminino") return falha("Informe se é homem ou mulher.");
  if (v.esperanca !== "outras_ovelhas" && v.esperanca !== "ungido") return falha("Esperança inválida.");
  if (v.sexo === "feminino" && v.designacao !== "publicador") {
    return falha("Ancião e servo ministerial devem ser homens.");
  }

  const nascimento = lerData(v.data_nascimento);
  const batismo = lerData(v.data_batismo);
  if (nascimento === undefined) return falha("Data de nascimento inválida.");
  if (batismo === undefined) return falha("Data de batismo inválida.");
  if (nascimento && batismo && batismo < nascimento) {
    return falha("A data de batismo não pode ser anterior ao nascimento.");
  }

  const ctx = await secretarioDaAcao();
  if (!ctx) return falha("Apenas o secretário pode alterar cadastros.");
  const { supabase, pessoa: secretario } = ctx;

  const dados = {
    nome: v.nome,
    designacao: v.designacao,
    grupo_id: v.grupo_id,
    pioneiro_regular: v.servico_integral === "pioneiro_regular",
    pioneiro_especial: v.servico_integral === "pioneiro_especial",
    missionario_campo: v.servico_integral === "missionario_campo",
    sexo: v.sexo,
    esperanca: v.esperanca,
    data_nascimento: nascimento,
    data_batismo: batismo,
  };

  const { error } = id
    ? await supabase
        .from("pessoas")
        .update({ ...dados, ativo: v.ativo })
        .eq("id", id)
        .eq("congregacao_id", secretario.congregacao_id)
    : await supabase
        .from("pessoas")
        .insert({ ...dados, congregacao_id: secretario.congregacao_id });

  if (error) {
    console.error("Erro ao salvar pessoa:", error);
    if (
      error.message.includes("pessoas_funcoes_anciao_check") ||
      error.message.includes("pessoas_secretario_anciao_check")
    ) {
      return falha("Esta pessoa tem uma função administrativa e precisa ser ancião.");
    }
    if (error.message.includes("pessoas_designacao_sexo_check")) {
      return falha("Ancião e servo ministerial devem ser homens.");
    }
    return falha(mensagemDoBanco(error, "Não foi possível salvar. Tente novamente."));
  }

  redirect("/secretario/pessoas");
}
