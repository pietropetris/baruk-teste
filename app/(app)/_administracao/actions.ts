"use server";

import { refresh } from "next/cache";
import { funcaoDaAcao, mensagemDoBanco } from "@/lib/permissoes";
import { ROTULO_FUNCAO_SERVO, type Funcao, type FuncaoServo } from "@/lib/types";

// Administração da congregação: o coordenador designa secretário e SS; ele e
// o secretário designam os superintendentes de grupo. As regras ficam nas
// funções do banco (migração 020); aqui só se traduz o resultado.

export type DesignacaoState = {
  status: "idle" | "sucesso" | "erro" | "confirmar";
  mensagem?: string;
  /** Pessoa escolhida (para manter a escolha após erro ou pedido de confirmação). */
  valor?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FUNCOES = { secretario: "secretário", superintendente_servico: "superintendente de serviço" } as const;

/** Secretário ou SS. Sem pessoa (só para o SS) = deixa a congregação sem SS. */
export async function designarFuncao(_prev: DesignacaoState, formData: FormData): Promise<DesignacaoState> {
  const funcao = String(formData.get("funcao") ?? "");
  const pessoaId = String(formData.get("pessoa_id") ?? "");
  const acumular = formData.get("acumular") === "1";

  if (!(funcao in FUNCOES)) return { status: "erro", mensagem: "Função inválida." };
  const rotulo = FUNCOES[funcao as keyof typeof FUNCOES];
  if (pessoaId === "" && funcao !== "superintendente_servico") {
    return { status: "erro", mensagem: "Escolha o secretário.", valor: pessoaId };
  }
  if (pessoaId !== "" && !UUID.test(pessoaId)) return { status: "erro", mensagem: "Pessoa inválida." };

  const ctx = await funcaoDaAcao(["coordenador"]);
  if (!ctx) return { status: "erro", mensagem: "Apenas o coordenador designa as funções." };

  const { error } =
    pessoaId === ""
      ? await ctx.supabase.rpc("remover_superintendente_servico", { congregacao: ctx.pessoa.congregacao_id })
      : await ctx.supabase.rpc("designar_funcao", { alvo: pessoaId, funcao, acumular });

  if (error) {
    if (error.code === "BK001") return { status: "confirmar", mensagem: error.message, valor: pessoaId };
    console.error("Erro ao designar função:", error);
    return { status: "erro", mensagem: mensagemDoBanco(error, "Não foi possível designar."), valor: pessoaId };
  }

  refresh();
  return {
    status: "sucesso",
    mensagem: pessoaId === "" ? "A congregação ficou sem superintendente de serviço." : `Designação de ${rotulo} salva.`,
  };
}

/** Quem designa cada função de servo (designar_servo, migração 022). */
const DESIGNA_SERVO: Record<FuncaoServo, Funcao> = {
  servo_contas: "secretario",
  servo_publicacoes: "superintendente_servico",
  servo_territorios: "superintendente_servico",
  admin_conta_bancaria: "coordenador",
  contato_manutencao: "coordenador",
};

/** Servo de contas, servo de publicações ou administrador da conta bancária (vazio = ninguém). */
export async function designarServo(_prev: DesignacaoState, formData: FormData): Promise<DesignacaoState> {
  const funcao = String(formData.get("funcao") ?? "");
  const pessoaId = String(formData.get("pessoa_id") ?? "");
  if (!(funcao in DESIGNA_SERVO)) return { status: "erro", mensagem: "Função inválida." };
  if (pessoaId !== "" && !UUID.test(pessoaId)) return { status: "erro", mensagem: "Pessoa inválida." };
  const rotulo = ROTULO_FUNCAO_SERVO[funcao as FuncaoServo];

  const ctx = await funcaoDaAcao([DESIGNA_SERVO[funcao as FuncaoServo]]);
  if (!ctx) return { status: "erro", mensagem: `Você não designa o ${rotulo.toLowerCase()}.` };

  const { error } = await ctx.supabase.rpc("designar_servo", {
    congregacao: ctx.pessoa.congregacao_id,
    funcao_servo: funcao,
    alvo: pessoaId === "" ? null : pessoaId,
  });
  if (error) {
    console.error("Erro ao designar servo:", error);
    return { status: "erro", mensagem: mensagemDoBanco(error, "Não foi possível designar."), valor: pessoaId };
  }

  refresh();
  return { status: "sucesso", mensagem: pessoaId === "" ? `Ninguém designado como ${rotulo.toLowerCase()}.` : `${rotulo} salvo.` };
}

/** Inclui ou tira um Editor de Designações (até 3; coordenador ou secretário, migração 025). */
export async function definirEditorDesignacoes(
  pessoaId: unknown,
  incluir: unknown,
): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  if (typeof pessoaId !== "string" || !UUID.test(pessoaId) || typeof incluir !== "boolean") {
    return { ok: false, mensagem: "Pessoa inválida." };
  }
  const ctx = await funcaoDaAcao(["coordenador", "secretario"]);
  if (!ctx) return { ok: false, mensagem: "Apenas o coordenador ou o secretário define os editores." };

  const { error } = await ctx.supabase.rpc("definir_editor_designacoes", {
    congregacao: ctx.pessoa.congregacao_id,
    alvo: pessoaId,
    incluir,
  });
  if (error) {
    console.error("Erro ao definir editor de designações:", error);
    return { ok: false, mensagem: mensagemDoBanco(error, "Não foi possível salvar.") };
  }
  refresh();
  return { ok: true };
}

/** Superintendente de um grupo (vazio = nenhum). */
export async function designarSuperintendenteGrupo(
  _prev: DesignacaoState,
  formData: FormData,
): Promise<DesignacaoState> {
  const grupo = Number(formData.get("grupo_id") ?? "");
  const pessoaId = String(formData.get("pessoa_id") ?? "");
  if (!Number.isInteger(grupo) || grupo <= 0) return { status: "erro", mensagem: "Grupo inválido." };
  if (pessoaId !== "" && !UUID.test(pessoaId)) return { status: "erro", mensagem: "Pessoa inválida." };

  const ctx = await funcaoDaAcao(["coordenador", "secretario"]);
  if (!ctx) return { status: "erro", mensagem: "Apenas o coordenador ou o secretário designa os superintendentes." };

  const { error } = await ctx.supabase.rpc("designar_superintendente_grupo", {
    grupo,
    superintendente: pessoaId === "" ? null : pessoaId,
  });
  if (error) {
    console.error("Erro ao designar superintendente de grupo:", error);
    return { status: "erro", mensagem: mensagemDoBanco(error, "Não foi possível designar."), valor: pessoaId };
  }

  refresh();
  return { status: "sucesso", mensagem: "Superintendente do grupo salvo." };
}
