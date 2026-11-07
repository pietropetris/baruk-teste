"use server";

import { refresh } from "next/cache";
import { getBaseDesignacoes, getSemana } from "@/lib/designacoes/dados";
import type { DadosExportacao } from "@/lib/designacoes/exportacao/tipos";
import { semanaValida } from "@/lib/designacoes/semana";
import type { Evento, Reuniao } from "@/lib/designacoes/tipos";
import { mensagemDoBanco } from "@/lib/permissoes";
import { getPessoa } from "@/lib/pessoa";

// Designações (migração 025). As regras (quem edita, quem pode cada parte,
// minutos, quantidade de partes) ficam no banco: salvar_reuniao,
// salvar_apoio, definir_evento_semana e as policies/triggers do campo e da
// limpeza. Aqui só se confere o formato e se traduz o resultado.

export type Resultado = { ok: true; mensagem?: string } | { ok: false; mensagem: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENTOS: Evento[] = ["normal", "visita_superintendente", "assembleia", "congresso", "reuniao_especial"];

const falha = (mensagem: string): Resultado => ({ ok: false, mensagem });

async function contexto() {
  const { supabase, pessoa } = await getPessoa();
  return pessoa ? { supabase, congregacao: pessoa.congregacao_id } : null;
}

function resultado(error: { code?: string; message: string } | null, padrao: string, mensagem?: string): Resultado {
  if (error) {
    console.error("Erro nas designações:", error);
    return falha(mensagemDoBanco(error, padrao));
  }
  refresh();
  return { ok: true, mensagem };
}

const idOuNulo = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : null);
const textoOuNulo = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

// Reuniões -----------------------------------------------------------------

type ParteEnviada = {
  secao: string;
  tipo: string;
  minutos: number | null;
  designado_id: string | null;
  ajudante_id: string | null;
  tema: string | null;
  nome_externo: string | null;
};

export async function salvarReuniao(semana: unknown, reuniao: unknown, partes: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  if (reuniao !== "meio_semana" && reuniao !== "fim_semana") return falha("Reunião inválida.");
  if (!Array.isArray(partes) || partes.length > 40) return falha("Partes inválidas.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");

  const limpas: ParteEnviada[] = partes.map((p: Record<string, unknown>) => ({
    secao: String(p?.secao ?? ""),
    tipo: String(p?.tipo ?? ""),
    minutos: Number.isInteger(p?.minutos) ? (p.minutos as number) : null,
    designado_id: idOuNulo(p?.designado_id),
    ajudante_id: idOuNulo(p?.ajudante_id),
    tema: textoOuNulo(p?.tema, 200),
    nome_externo: textoOuNulo(p?.nome_externo, 120),
  }));
  const { error } = await ctx.supabase.rpc("salvar_reuniao", {
    congregacao: ctx.congregacao,
    semana_reuniao: semana,
    tipo_reuniao: reuniao as Reuniao,
    partes: limpas,
  });
  return resultado(error, "Não foi possível salvar a reunião.", "Designações salvas.");
}

export async function definirEvento(semana: unknown, evento: unknown, superintendente: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  if (!EVENTOS.includes(evento as Evento)) return falha("Evento inválido.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase.rpc("definir_evento_semana", {
    congregacao: ctx.congregacao,
    semana_reuniao: semana,
    evento_semana: evento,
    nome_superintendente: textoOuNulo(superintendente, 120),
  });
  return resultado(error, "Não foi possível salvar a semana.", "Semana salva.");
}

/** Horário personalizado de uma reunião na semana especial (vazio limpa). */
export async function definirHorarioSemana(semana: unknown, reuniao: unknown, horario: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  if (reuniao !== "meio_semana" && reuniao !== "fim_semana") return falha("Reunião inválida.");
  const texto = typeof horario === "string" ? horario.trim() : "";
  if (texto !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(texto)) return falha("Horário inválido.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase.rpc("definir_horario_semana", {
    congregacao: ctx.congregacao,
    semana_reuniao: semana,
    tipo_reuniao: reuniao,
    horario_novo: texto === "" ? null : texto,
  });
  return resultado(error, "Não foi possível salvar o horário.", "Horário salvo.");
}

export async function salvarApoio(semana: unknown, partes: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  if (!Array.isArray(partes) || partes.length > 20) return falha("Designações inválidas.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const limpas = partes
    .map((p: Record<string, unknown>) => ({
      reuniao: String(p?.reuniao ?? ""),
      tipo: String(p?.tipo ?? ""),
      designado_id: idOuNulo(p?.designado_id),
    }))
    .filter((p) => p.designado_id);
  const { error } = await ctx.supabase.rpc("salvar_apoio", {
    congregacao: ctx.congregacao,
    semana_reuniao: semana,
    partes: limpas,
  });
  return resultado(error, "Não foi possível salvar.", "Indicadores e som salvos.");
}

// Campo --------------------------------------------------------------------

export type SaidaEnviada = {
  id?: number;
  dia_semana: number;
  horario: string;
  local: "urbano" | "rural" | "alternado";
  alternancia_inicio: string | null;
  alternancia_local: "urbano" | "rural" | null;
  dirigente_fixo_id: string | null;
};

export async function salvarSaida(dados: SaidaEnviada): Promise<Resultado> {
  const dia = Number(dados?.dia_semana);
  if (!Number.isInteger(dia) || dia < 1 || dia > 7) return falha("Escolha o dia.");
  if (typeof dados.horario !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(dados.horario)) {
    return falha("Informe o horário (ex.: 08:30).");
  }
  if (!["urbano", "rural", "alternado"].includes(dados.local)) return falha("Escolha o local.");
  const alternado = dados.local === "alternado";
  if (alternado && (!semanaValida(dados.alternancia_inicio) || !["urbano", "rural"].includes(dados.alternancia_local ?? ""))) {
    return falha("Na saída alternada, diga o local desta semana.");
  }
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");

  const linha = {
    congregacao_id: ctx.congregacao,
    dia_semana: dia,
    horario: dados.horario,
    local: dados.local,
    alternancia_inicio: alternado ? dados.alternancia_inicio : null,
    alternancia_local: alternado ? dados.alternancia_local : null,
    dirigente_fixo_id: idOuNulo(dados.dirigente_fixo_id),
  };
  const { error } = Number.isInteger(dados.id)
    ? await ctx.supabase.from("saidas_campo").update(linha).eq("id", dados.id!).eq("congregacao_id", ctx.congregacao)
    : await ctx.supabase.from("saidas_campo").insert(linha);
  return resultado(error, "Não foi possível salvar a saída.", "Saída salva.");
}

export async function excluirSaida(id: unknown): Promise<Resultado> {
  if (!Number.isInteger(id)) return falha("Saída inválida.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase
    .from("saidas_campo")
    .delete()
    .eq("id", id as number)
    .eq("congregacao_id", ctx.congregacao);
  return resultado(error, "Não foi possível excluir a saída.", "Saída excluída.");
}

/** Dirigentes da semana: [{saida_id, dirigente_id}] (vazio = sem dirigente). */
export async function salvarDirigentes(semana: unknown, dirigentes: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  if (!Array.isArray(dirigentes) || dirigentes.length > 50) return falha("Dirigentes inválidos.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const linhas = dirigentes
    .filter((d: Record<string, unknown>) => Number.isInteger(d?.saida_id))
    .map((d: Record<string, unknown>) => ({
      saida_id: d.saida_id as number,
      semana,
      congregacao_id: ctx.congregacao,
      dirigente_id: idOuNulo(d.dirigente_id),
    }));
  if (linhas.length === 0) return { ok: true };
  const { error } = await ctx.supabase.from("designacoes_campo").upsert(linhas, { onConflict: "saida_id,semana" });
  return resultado(error, "Não foi possível salvar os dirigentes.", "Dirigentes salvos.");
}

// Limpeza ------------------------------------------------------------------

export async function criarGrupoLimpeza(nome: unknown): Promise<Resultado> {
  const texto = textoOuNulo(nome, 60);
  if (!texto) return falha("Dê um nome ao grupo.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { data: ultimo } = await ctx.supabase
    .from("grupos_limpeza")
    .select("ordem")
    .eq("congregacao_id", ctx.congregacao)
    .order("ordem", { ascending: false })
    .limit(1)
    .maybeSingle<{ ordem: number }>();
  const { error } = await ctx.supabase
    .from("grupos_limpeza")
    .insert({ congregacao_id: ctx.congregacao, nome: texto, ordem: (ultimo?.ordem ?? 0) + 1 });
  return resultado(error, "Não foi possível criar o grupo.", "Grupo criado.");
}

export async function renomearGrupoLimpeza(id: unknown, nome: unknown): Promise<Resultado> {
  const texto = textoOuNulo(nome, 60);
  if (!Number.isInteger(id) || !texto) return falha("Dê um nome ao grupo.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase
    .from("grupos_limpeza")
    .update({ nome: texto })
    .eq("id", id as number)
    .eq("congregacao_id", ctx.congregacao);
  return resultado(error, "Não foi possível renomear o grupo.");
}

export async function excluirGrupoLimpeza(id: unknown): Promise<Resultado> {
  if (!Number.isInteger(id)) return falha("Grupo inválido.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase
    .from("grupos_limpeza")
    .delete()
    .eq("id", id as number)
    .eq("congregacao_id", ctx.congregacao);
  return resultado(error, "Não foi possível excluir o grupo.", "Grupo excluído.");
}

/** Troca a posição de dois grupos no rodízio. */
export async function trocarOrdemLimpeza(a: unknown, b: unknown): Promise<Resultado> {
  if (!Number.isInteger(a) || !Number.isInteger(b)) return falha("Grupo inválido.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { data, error } = await ctx.supabase
    .from("grupos_limpeza")
    .select("id, ordem")
    .eq("congregacao_id", ctx.congregacao)
    .in("id", [a as number, b as number])
    .overrideTypes<{ id: number; ordem: number }[], { merge: false }>();
  if (error || !data || data.length !== 2) return falha("Não foi possível mudar a ordem.");
  const [x, y] = data;
  // Ordens iguais (grupos antigos): usa a posição pelo id para desempatar.
  const ox = x.ordem === y.ordem ? Math.min(x.id, y.id) : x.ordem;
  const oy = x.ordem === y.ordem ? Math.max(x.id, y.id) : y.ordem;
  const r1 = await ctx.supabase.from("grupos_limpeza").update({ ordem: oy }).eq("id", x.id);
  const r2 = await ctx.supabase.from("grupos_limpeza").update({ ordem: ox }).eq("id", y.id);
  return resultado(r1.error ?? r2.error, "Não foi possível mudar a ordem.");
}

/** Põe a pessoa no grupo (tirando-a do grupo em que estava). */
export async function moverMembroLimpeza(pessoaId: unknown, grupoId: unknown): Promise<Resultado> {
  const pessoa = idOuNulo(pessoaId);
  if (!pessoa || !Number.isInteger(grupoId)) return falha("Escolha a pessoa.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase
    .from("grupos_limpeza_membros")
    .upsert({ pessoa_id: pessoa, grupo_id: grupoId as number }, { onConflict: "pessoa_id" });
  return resultado(error, "Não foi possível incluir a pessoa.");
}

export async function removerMembroLimpeza(pessoaId: unknown): Promise<Resultado> {
  const pessoa = idOuNulo(pessoaId);
  if (!pessoa) return falha("Pessoa inválida.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase.from("grupos_limpeza_membros").delete().eq("pessoa_id", pessoa);
  return resultado(error, "Não foi possível tirar a pessoa do grupo.");
}

/** Semana em que o primeiro grupo da ordem limpa (o rodízio segue dela). */
export async function definirInicioLimpeza(semana: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase
    .from("limpeza_config")
    .upsert({ congregacao_id: ctx.congregacao, semana_inicio: semana }, { onConflict: "congregacao_id" });
  return resultado(error, "Não foi possível salvar o rodízio.", "Rodízio salvo.");
}

/** Exceção numa semana: outro grupo (null = volta ao rodízio). */
export async function definirExcecaoLimpeza(semana: unknown, grupoId: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } =
    grupoId === null
      ? await ctx.supabase.from("limpeza_semanas").delete().eq("congregacao_id", ctx.congregacao).eq("semana", semana)
      : Number.isInteger(grupoId)
        ? await ctx.supabase
            .from("limpeza_semanas")
            .upsert({ congregacao_id: ctx.congregacao, semana, grupo_id: grupoId as number }, { onConflict: "congregacao_id,semana" })
        : { error: { message: "Grupo inválido." } };
  return resultado(error, "Não foi possível salvar a semana.", "Semana salva.");
}

// Território de cada saída (migração 033) ------------------------------------

/** Designa o território de uma saída; território nulo = a próxima da sequência. */
export async function designarTerritorio(
  semana: unknown,
  saidaId: unknown,
  territorio: unknown,
  divisao: unknown,
): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  if (!Number.isInteger(saidaId)) return falha("Saída inválida.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase.rpc("designar_territorio", {
    saida: saidaId as number,
    semana_ref: semana,
    territorio: idOuNulo(territorio),
    divisao: idOuNulo(divisao),
  });
  return resultado(error, "Não foi possível designar o território.", "Território designado.");
}

/** Preenche com a sequência as saídas da semana que ainda não têm território. */
export async function designarTerritoriosSemana(semana: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { data, error } = await ctx.supabase.rpc("designar_territorios_semana", { semana_ref: semana });
  if (error) return resultado(error, "Não foi possível designar os territórios.");
  const r = data as { designadas: number; sem_unidade: number };
  const aviso =
    r.sem_unidade > 0
      ? ` ${r.sem_unidade} ${r.sem_unidade === 1 ? "saída ficou" : "saídas ficaram"} sem território disponível (todos cobertos ou já designados, ou sem território cadastrado deste tipo).`
      : "";
  return resultado(null, "", `${r.designadas} ${r.designadas === 1 ? "saída designada" : "saídas designadas"}.${aviso}`);
}

export async function removerDesignacaoTerritorio(semana: unknown, saidaId: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  if (!Number.isInteger(saidaId)) return falha("Saída inválida.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase.rpc("remover_designacao_territorio", {
    saida: saidaId as number,
    semana_ref: semana,
  });
  return resultado(error, "Não foi possível remover.");
}

// Exportação (PDF e JPEG) -------------------------------------------------------

/**
 * Dados das reuniões do meio de semana para exportar, com os nomes já
 * resolvidos. É só leitura do que todos da congregação já veem; o desenho do
 * PDF/JPEG acontece no navegador.
 */
export async function dadosExportacaoMeio(
  semanas: unknown,
): Promise<{ ok: true; dados: DadosExportacao } | { ok: false; mensagem: string }> {
  if (!Array.isArray(semanas) || semanas.length === 0 || semanas.length > 52 || !semanas.every(semanaValida)) {
    return { ok: false, mensagem: "Escolha as semanas." };
  }
  const base = await getBaseDesignacoes();
  const { pessoa } = await getPessoa();
  if (!base || !pessoa) return { ok: false, mensagem: "Seu cadastro não está ativo." };

  const nomes = new Map(base.pessoas.map((p) => [p.id, p.nome]));
  const nomeDe = (id: string | null, externo: string | null) => (id ? (nomes.get(id) ?? null) : externo);
  const unicas = [...new Set(semanas as string[])].sort();
  const dados = await Promise.all(unicas.map((s) => getSemana(s)));

  return {
    ok: true,
    dados: {
      congregacao: pessoa.congregacao?.nome ?? "Congregação",
      semanas: unicas.map((semana, i) => ({
        semana,
        evento: dados[i].evento,
        superintendente: dados[i].superintendente,
        horario: dados[i].horarioMeio,
        partes: dados[i].partes
          .filter((p) => p.reuniao === "meio_semana")
          .map((p) => ({
            secao: p.secao,
            tipo: p.tipo,
            ordem: p.ordem,
            tema: p.tema,
            minutos: p.minutos,
            designado: nomeDe(p.designado_id, p.nome_externo),
            ajudante: nomeDe(p.ajudante_id, null),
          })),
      })),
    },
  };
}
