"use server";

import { refresh } from "next/cache";
import { inteiro } from "@/lib/formulario";
import { mesAtual, mesValido, paraData, rotuloMesTitulo } from "@/lib/mes";
import { mensagemDoBanco, secretarioDaAcao } from "@/lib/permissoes";
import { ehPioneiro, TIPOS_SERVICO, type TipoServico } from "@/lib/types";

// Edição do Registro de Publicador pelo secretário: relatório do mês e
// observação do secretário (registro oficial). O RLS confere que a pessoa é
// da congregação do secretário.

export type EdicaoState = {
  status: "idle" | "sucesso" | "erro";
  mensagem?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const erro = (mensagem: string): EdicaoState => ({ status: "erro", mensagem });

/** Pessoa e mês do formulário: qualquer mês até o atual. */
function lerAlvo(formData: FormData) {
  const pessoaId = String(formData.get("pessoa_id") ?? "");
  const mes = String(formData.get("mes") ?? "");
  if (!UUID.test(pessoaId) || !mesValido(mes) || mes > mesAtual()) return null;
  return { pessoaId, mes };
}

type CamposRelatorio = {
  tipo_servico: TipoServico;
  horas: number;
  horas_abono: number;
  estudos: number;
  participou_ministerio: boolean;
};

/**
 * Lê um relatório dos campos tipo_<chave>, horas_<chave>, abono_<chave>,
 * participou_<chave> e estudos_<chave>. Tipo vazio = sem relatório (null);
 * erro = mensagem começando por `nome`.
 */
function lerRelatorio(formData: FormData, chave: string, nome: string): CamposRelatorio | null | string {
  const tipoTexto = String(formData.get(`tipo_${chave}`) ?? "");
  if (tipoTexto === "") return null;

  const tipo = tipoTexto as TipoServico;
  if (!TIPOS_SERVICO.includes(tipo)) return `${nome}: escolha o serviço no mês.`;

  const estudos = inteiro(formData.get(`estudos_${chave}`), 999);
  if (estudos === null) return `${nome}: estudos devem ser um número inteiro.`;

  if (!ehPioneiro(tipo)) {
    return {
      tipo_servico: tipo,
      horas: 0,
      horas_abono: 0,
      estudos,
      participou_ministerio: formData.get(`participou_${chave}`) === "on",
    };
  }
  const horas = inteiro(formData.get(`horas_${chave}`), 744);
  if (horas === null) return `${nome}: horas devem ser um número inteiro entre 0 e 744.`;
  // Abono (LDC) é só de pioneiros regulares.
  const abono = tipo === "pioneiro_regular" ? inteiro(formData.get(`abono_${chave}`), 744) : 0;
  if (abono === null) return `${nome}: o abono deve ser um número inteiro de horas.`;
  return { tipo_servico: tipo, horas, horas_abono: abono, estudos, participou_ministerio: horas > 0 };
}

/**
 * "Editar todos": grava de uma vez os meses preenchidos na tabela do registro
 * (ex.: histórico de quem veio de outra congregação). Os campos de cada mês
 * vêm como tipo_<mes>, horas_<mes>, participou_<mes> e estudos_<mes>; meses
 * com tipo vazio ficam sem relatório. Um único upsert: grava tudo ou nada, e
 * não toca nas observações do publicador.
 */
export async function salvarRelatoriosEmMassa(
  _prev: EdicaoState,
  formData: FormData,
): Promise<EdicaoState> {
  const pessoaId = String(formData.get("pessoa_id") ?? "");
  if (!UUID.test(pessoaId)) return erro("Publicador inválido.");

  const meses = formData.getAll("meses").map(String);
  if (meses.length === 0 || meses.length > 12 || meses.some((m) => !mesValido(m) || m > mesAtual())) {
    return erro("Meses inválidos.");
  }

  const linhas = [];
  for (const mes of meses) {
    const lido = lerRelatorio(formData, mes, rotuloMesTitulo(mes));
    if (typeof lido === "string") return erro(lido);
    if (lido) linhas.push({ publicador_id: pessoaId, mes: paraData(mes), ...lido });
  }

  if (linhas.length === 0) return erro("Nenhum mês preenchido.");

  const ctx = await secretarioDaAcao();
  if (!ctx) return erro("Apenas o secretário pode editar registros.");

  // Novos relatórios recebem enviado_em pelo padrão do banco; os existentes
  // mantêm a data de envio e as observações do publicador.
  const { error } = await ctx.supabase
    .from("relatorios")
    .upsert(linhas, { onConflict: "publicador_id,mes" });

  if (error) {
    console.error("Erro ao salvar registros em massa:", error);
    return erro(mensagemDoBanco(error, "Não foi possível salvar. Nenhum mês foi alterado."));
  }

  refresh();
  return {
    status: "sucesso",
    mensagem: `${linhas.length} ${linhas.length === 1 ? "mês salvo" : "meses salvos"}.`,
  };
}

/**
 * "Editar relatórios do mês" (Visão Congregacional): grava de uma vez o mês
 * das pessoas de um grupo. Campos por pessoa com a chave = id da pessoa;
 * tipo vazio = continua sem relatório. Um único upsert (tudo ou nada), sem
 * tocar nas observações do publicador.
 */
export async function salvarMesEmMassa(_prev: EdicaoState, formData: FormData): Promise<EdicaoState> {
  const mes = String(formData.get("mes") ?? "");
  if (!mesValido(mes) || mes > mesAtual()) return erro("Mês inválido.");
  const pessoas = formData.getAll("pessoas").map(String);
  if (pessoas.length === 0 || pessoas.length > 500 || pessoas.some((id) => !UUID.test(id))) {
    return erro("Pessoas inválidas.");
  }

  const linhas = [];
  for (const id of pessoas) {
    const nome = String(formData.get(`nome_${id}`) ?? "Publicador").slice(0, 120);
    const lido = lerRelatorio(formData, id, nome);
    if (typeof lido === "string") return erro(lido);
    if (lido) linhas.push({ publicador_id: id, mes: paraData(mes), ...lido });
  }
  if (linhas.length === 0) return erro("Nenhum relatório preenchido.");

  const ctx = await secretarioDaAcao();
  if (!ctx) return erro("Apenas o secretário pode editar relatórios.");

  const { error } = await ctx.supabase.from("relatorios").upsert(linhas, { onConflict: "publicador_id,mes" });
  if (error) {
    console.error("Erro ao salvar relatórios do mês:", error);
    return erro(mensagemDoBanco(error, "Não foi possível salvar. Nenhum relatório foi alterado."));
  }

  refresh();
  return {
    status: "sucesso",
    mensagem: `${linhas.length} ${linhas.length === 1 ? "relatório salvo" : "relatórios salvos"}.`,
  };
}

/** Lança ou corrige o relatório do mês. */
export async function salvarRelatorio(_prev: EdicaoState, formData: FormData): Promise<EdicaoState> {
  const alvo = lerAlvo(formData);
  if (!alvo) return erro("Publicador ou mês inválido.");

  const tipo = String(formData.get("tipo_servico") ?? "") as TipoServico;
  if (!TIPOS_SERVICO.includes(tipo)) return erro("Escolha o serviço no mês.");

  const estudos = inteiro(formData.get("estudos"), 999);
  if (estudos === null) return erro("Estudos bíblicos devem ser um número inteiro.");

  let horas = 0;
  let abono = 0;
  let participou: boolean;
  if (ehPioneiro(tipo)) {
    const valor = inteiro(formData.get("horas"), 744);
    if (valor === null) return erro("Horas devem ser um número inteiro entre 0 e 744.");
    // Abono (LDC) é só de pioneiros regulares.
    const valorAbono = tipo === "pioneiro_regular" ? inteiro(formData.get("horas_abono"), 744) : 0;
    if (valorAbono === null) return erro("O abono deve ser um número inteiro de horas.");
    horas = valor;
    abono = valorAbono;
    participou = horas > 0;
  } else {
    participou = formData.get("participou") === "on";
  }

  const ctx = await secretarioDaAcao();
  if (!ctx) return erro("Apenas o secretário pode editar registros.");

  // Não mexe nas observações do publicador: só atualiza os números do mês.
  const { data: existente } = await ctx.supabase
    .from("relatorios")
    .select("id")
    .eq("publicador_id", alvo.pessoaId)
    .eq("mes", paraData(alvo.mes))
    .maybeSingle<{ id: number }>();

  const dados = {
    tipo_servico: tipo,
    horas,
    horas_abono: abono,
    estudos,
    participou_ministerio: participou,
  };

  const { error } = existente
    ? await ctx.supabase.from("relatorios").update(dados).eq("id", existente.id)
    : await ctx.supabase.from("relatorios").insert({
        ...dados,
        publicador_id: alvo.pessoaId,
        mes: paraData(alvo.mes),
        enviado_em: new Date().toISOString(),
      });

  if (error) {
    console.error("Erro ao salvar relatório:", error);
    return erro(mensagemDoBanco(error, "Não foi possível salvar o relatório."));
  }

  refresh();
  return { status: "sucesso", mensagem: existente ? "Relatório editado." : "Relatório lançado." };
}

/** Grava a observação do secretário do mês; texto vazio a remove. */
export async function salvarObservacaoSecretario(
  _prev: EdicaoState,
  formData: FormData,
): Promise<EdicaoState> {
  const alvo = lerAlvo(formData);
  if (!alvo) return erro("Publicador ou mês inválido.");

  const texto = String(formData.get("texto") ?? "").trim();
  if (texto.length > 1000) return erro("A observação pode ter no máximo 1000 caracteres.");

  const ctx = await secretarioDaAcao();
  if (!ctx) return erro("Apenas o secretário pode editar registros.");

  const { error } = texto
    ? await ctx.supabase
        .from("observacoes_registro")
        .upsert(
          { publicador_id: alvo.pessoaId, mes: paraData(alvo.mes), texto },
          { onConflict: "publicador_id,mes" },
        )
    : await ctx.supabase
        .from("observacoes_registro")
        .delete()
        .eq("publicador_id", alvo.pessoaId)
        .eq("mes", paraData(alvo.mes))
        .eq("congregacao_id", ctx.pessoa.congregacao_id);

  if (error) {
    console.error("Erro ao salvar observação do secretário:", error);
    return erro(mensagemDoBanco(error, "Não foi possível salvar a observação."));
  }

  refresh();
  return { status: "sucesso", mensagem: texto ? "Observação salva." : "Observação removida." };
}
