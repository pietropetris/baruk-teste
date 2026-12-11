"use server";

import { refresh } from "next/cache";
import { redefinirSegundoFator } from "@/lib/doisfatores";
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
const FUNCOES = {
  secretario: "secretário",
  superintendente_servico: "superintendente de serviço",
} as const;

/** Secretário ou SS. Sem pessoa (só para o SS) = deixa a congregação sem SS. */
export async function designarFuncao(_prev: DesignacaoState, formData: FormData): Promise<DesignacaoState> {
  const funcao = String(formData.get("funcao") ?? "");
  const pessoaId = String(formData.get("pessoa_id") ?? "");
  const acumular = formData.get("acumular") === "1";

  if (!(funcao in FUNCOES)) return { status: "erro", mensagem: "Função inválida." };
  const rotulo = FUNCOES[funcao as keyof typeof FUNCOES];
  if (pessoaId === "" && funcao !== "superintendente_servico") {
    return {
      status: "erro",
      mensagem: "Escolha o secretário.",
      valor: pessoaId,
    };
  }
  if (pessoaId !== "" && !UUID.test(pessoaId)) return { status: "erro", mensagem: "Pessoa inválida." };

  const ctx = await funcaoDaAcao(["coordenador"]);
  if (!ctx)
    return {
      status: "erro",
      mensagem: "Apenas o coordenador designa as funções.",
    };

  const { error } =
    pessoaId === ""
      ? await ctx.supabase.rpc("remover_superintendente_servico", {
          congregacao: ctx.pessoa.congregacao_id,
        })
      : await ctx.supabase.rpc("designar_funcao", {
          alvo: pessoaId,
          funcao,
          acumular,
        });

  if (error) {
    if (error.code === "BK001") return { status: "confirmar", mensagem: error.message, valor: pessoaId };
    console.error("Erro ao designar função:", error);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível designar."),
      valor: pessoaId,
    };
  }

  refresh();
  return {
    status: "sucesso",
    mensagem:
      pessoaId === "" ? "A congregação ficou sem superintendente de serviço." : `Designação de ${rotulo} salva.`,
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
  if (!ctx)
    return {
      status: "erro",
      mensagem: `Você não designa o ${rotulo.toLowerCase()}.`,
    };

  const { error } = await ctx.supabase.rpc("designar_servo", {
    congregacao: ctx.pessoa.congregacao_id,
    funcao_servo: funcao,
    alvo: pessoaId === "" ? null : pessoaId,
  });
  if (error) {
    console.error("Erro ao designar servo:", error);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível designar."),
      valor: pessoaId,
    };
  }

  refresh();
  return {
    status: "sucesso",
    mensagem: pessoaId === "" ? `Ninguém designado como ${rotulo.toLowerCase()}.` : `${rotulo} salvo.`,
  };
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
  if (!ctx)
    return {
      ok: false,
      mensagem: "Apenas o coordenador ou o secretário define os editores.",
    };

  const { error } = await ctx.supabase.rpc("definir_editor_designacoes", {
    congregacao: ctx.pessoa.congregacao_id,
    alvo: pessoaId,
    incluir,
  });
  if (error) {
    console.error("Erro ao definir editor de designações:", error);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível salvar."),
    };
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
  if (!ctx)
    return {
      status: "erro",
      mensagem: "Apenas o coordenador ou o secretário designa os superintendentes.",
    };

  const { error } = await ctx.supabase.rpc("designar_superintendente_grupo", {
    grupo,
    superintendente: pessoaId === "" ? null : pessoaId,
  });
  if (error) {
    console.error("Erro ao designar superintendente de grupo:", error);
    return {
      status: "erro",
      mensagem: mensagemDoBanco(error, "Não foi possível designar."),
      valor: pessoaId,
    };
  }

  refresh();
  return { status: "sucesso", mensagem: "Superintendente do grupo salvo." };
}

// Segundo fator dos anciãos (migração 045) ------------------------------------

/** O coordenador liga ou desliga a exigência do 2FA para os anciãos (só com a própria sessão já no 2FA). */
export async function definirExigir2FA(valor: boolean): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  const ctx = await funcaoDaAcao(["coordenador"]);
  if (!ctx)
    return {
      ok: false,
      mensagem: "Apenas o coordenador define a exigência do segundo fator.",
    };
  const { error } = await ctx.supabase.rpc("definir_exigir_2fa", { valor });
  if (error) {
    console.error("Erro ao definir a exigência do 2FA:", error);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível alterar a exigência."),
    };
  }
  refresh();
  return { ok: true };
}

/** O coordenador remove o app autenticador de um ancião (perdeu o celular e os códigos); ele cadastra outro ao entrar. */
export async function redefinir2FA(pessoaId: string): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  if (!UUID.test(pessoaId)) return { ok: false, mensagem: "Pessoa inválida." };
  const ctx = await funcaoDaAcao(["coordenador"]);
  if (!ctx)
    return {
      ok: false,
      mensagem: "Apenas o coordenador redefine o segundo fator.",
    };
  if (pessoaId === ctx.pessoa.id) {
    return {
      ok: false,
      mensagem: "Para o seu próprio acesso, peça ao administrador da instalação.",
    };
  }
  // A leitura passa pelo RLS: só aparece quem é da mesma congregação.
  const { data: alvo } = await ctx.supabase
    .from("pessoas")
    .select("usuario_id")
    .eq("id", pessoaId)
    .eq("congregacao_id", ctx.pessoa.congregacao_id)
    .maybeSingle<{ usuario_id: string | null }>();
  if (!alvo?.usuario_id) return { ok: false, mensagem: "Essa pessoa não tem acesso ao app." };
  const ok = await redefinirSegundoFator(alvo.usuario_id);
  if (!ok)
    return {
      ok: false,
      mensagem: "Não foi possível redefinir agora. Tente de novo.",
    };
  refresh();
  return { ok: true };
}

/** O coordenador autoriza (ou não) servos ministeriais como secretário ou SS (migração 046). */
export async function definirComissaoServos(valor: boolean): Promise<{ ok: true } | { ok: false; mensagem: string }> {
  const ctx = await funcaoDaAcao(["coordenador"]);
  if (!ctx) return { ok: false, mensagem: "Apenas o coordenador define isso." };
  const { error } = await ctx.supabase.rpc("definir_comissao_aceita_servos", {
    valor,
  });
  if (error) {
    console.error("Erro ao definir servos na comissão:", error);
    return {
      ok: false,
      mensagem: mensagemDoBanco(error, "Não foi possível alterar."),
    };
  }
  refresh();
  return { ok: true };
}
