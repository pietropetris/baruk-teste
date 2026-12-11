"use server";

import { refresh } from "next/cache";
import { getBaseDesignacoes, getSemana } from "@/lib/designacoes/dados";
import { carregarDadosSorteio } from "@/lib/designacoes/dados-sorteio";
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
const textoOuNulo = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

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

/** Dia da assembleia (dentro da semana do evento); vazio limpa. As saídas desse dia ficam anuladas. */
export async function definirDataAssembleia(semana: unknown, data: unknown): Promise<Resultado> {
  if (!semanaValida(semana)) return falha("Semana inválida.");
  const texto = typeof data === "string" ? data.trim() : "";
  if (texto !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(texto)) return falha("Data inválida.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const { error } = await ctx.supabase.rpc("definir_assembleia_data", {
    congregacao: ctx.congregacao,
    semana_reuniao: semana,
    data_nova: texto === "" ? null : texto,
  });
  return resultado(error, "Não foi possível salvar a data da assembleia.", "Data da assembleia salva.");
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
  /** Quanto dura a saída, em minutos (de 15 a 480). */
  duracao_minutos: number;
  local: "urbano" | "rural" | "alternado";
  alternancia_inicio: string | null;
  alternancia_local: "urbano" | "rural" | null;
  /** Dirigente fixo (da saída, se ela reúne vários grupos). */
  dirigente_fixo_id: string | null;
  /** Saída avulsa: a data (AAAA-MM-DD); o dia da semana vem dela. Nulo = saída fixa, toda semana. */
  data?: string | null;
  /** Ocasião da saída avulsa (campanha, evento, feriado…). */
  descricao?: string | null;
  /** A saída avulsa é da programação da visita do superintendente. */
  visita?: boolean;
  /** Grupos de campo da saída; vazio = a congregação toda. Vários = um encontro, uma linha por grupo. */
  grupos?: number[];
};

/** Resultado de salvarSaida: com o id da saída (a linha de menor id, que fica ligada ao testemunho público). */
export type ResultadoSaida = Resultado & { id?: number };

export async function salvarSaida(dados: SaidaEnviada): Promise<ResultadoSaida> {
  const dataAvulsa = typeof dados?.data === "string" && dados.data !== "" ? dados.data : null;
  if (dataAvulsa !== null) {
    const d = new Date(`${dataAvulsa}T12:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(dataAvulsa) ||
      Number.isNaN(d.getTime()) ||
      d.toISOString().slice(0, 10) !== dataAvulsa
    ) {
      return falha("Informe a data da saída avulsa (dd/mm/aaaa).");
    }
  }
  const descricao = dataAvulsa
    ? (typeof dados?.descricao === "string" ? dados.descricao.trim().slice(0, 80) : "") || null
    : null;
  if (dataAvulsa && dados.local === "alternado") return falha("Uma saída avulsa precisa ser urbana ou rural.");
  const dia = dataAvulsa ? ((new Date(`${dataAvulsa}T12:00:00Z`).getUTCDay() + 6) % 7) + 1 : Number(dados?.dia_semana);
  if (!Number.isInteger(dia) || dia < 1 || dia > 7) return falha("Escolha o dia.");
  if (typeof dados.horario !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(dados.horario)) {
    return falha("Informe o horário (ex.: 08:30).");
  }
  const duracao = Number(dados?.duracao_minutos ?? 120);
  if (!Number.isInteger(duracao) || duracao < 15 || duracao > 480)
    return falha("Informe a duração da saída (de 15 minutos a 8 horas).");
  if (!["urbano", "rural", "alternado"].includes(dados.local)) return falha("Escolha o local.");
  const alternado = dados.local === "alternado";
  if (
    alternado &&
    (!semanaValida(dados.alternancia_inicio) || !["urbano", "rural"].includes(dados.alternancia_local ?? ""))
  ) {
    return falha("Na saída alternada, diga o local desta semana.");
  }
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");

  const grupos = [
    ...new Set((Array.isArray(dados.grupos) ? dados.grupos : []).filter((g) => Number.isInteger(g))),
  ] as number[];
  if (grupos.length > 12) return falha("Escolha até 12 grupos.");
  if (grupos.length > 0) {
    const { data: validos, error: erroGrupos } = await ctx.supabase
      .from("grupos")
      .select("id")
      .eq("congregacao_id", ctx.congregacao)
      .in("id", grupos);
    if (erroGrupos || (validos ?? []).length !== grupos.length) return falha("Grupo de campo inválido.");
  }

  // Linhas que já existem desta saída (se ela reúne grupos, todas as do encontro).
  type Linha = {
    id: number;
    grupo_id: number | null;
    encontro_id: string | null;
  };
  let existentes: Linha[] = [];
  if (Number.isInteger(dados.id)) {
    const { data: base, error: erroBase } = await ctx.supabase
      .from("saidas_campo")
      .select("id, grupo_id, encontro_id")
      .eq("id", dados.id!)
      .eq("congregacao_id", ctx.congregacao)
      .maybeSingle<Linha>();
    if (erroBase || !base) return falha("Saída não encontrada.");
    if (base.encontro_id) {
      const { data: todas, error: erroTodas } = await ctx.supabase
        .from("saidas_campo")
        .select("id, grupo_id, encontro_id")
        .eq("encontro_id", base.encontro_id)
        .eq("congregacao_id", ctx.congregacao)
        .overrideTypes<Linha[], { merge: false }>();
      if (erroTodas) return falha("Não foi possível carregar a saída.");
      existentes = todas ?? [base];
    } else {
      existentes = [base];
    }
  }

  // Várias linhas (uma por grupo) = um encontro; o dirigente fixo vale para o encontro todo.
  const multi = grupos.length > 1;
  const encontro = multi ? (existentes.find((e) => e.encontro_id)?.encontro_id ?? crypto.randomUUID()) : null;
  const fixo = idOuNulo(dados.dirigente_fixo_id);
  const linhaDe = (grupo: number | null) => ({
    congregacao_id: ctx.congregacao,
    dia_semana: dia,
    data: dataAvulsa,
    descricao,
    visita: Boolean(dataAvulsa && dados.visita),
    horario: dados.horario,
    duracao_minutos: duracao,
    local: dados.local,
    alternancia_inicio: alternado ? dados.alternancia_inicio : null,
    alternancia_local: alternado ? dados.alternancia_local : null,
    grupo_id: grupo,
    encontro_id: encontro,
    dirigente_fixo_id: multi ? null : fixo,
    encontro_dirigente_fixo_id: multi ? fixo : null,
  });

  // Cada grupo escolhido fica com a linha dele; as linhas sobrando viram as dos grupos novos
  // (mantém dirigentes e territórios já designados); o resto se insere ou se exclui.
  const alvos: (number | null)[] = grupos.length > 0 ? grupos : [null];
  const livres = [...existentes];
  const pares: { alvo: number | null; id: number | null }[] = [];
  for (const g of alvos) {
    const i = livres.findIndex((e) => e.grupo_id === g);
    if (i >= 0) pares.push({ alvo: g, id: livres.splice(i, 1)[0].id });
    else pares.push({ alvo: g, id: null });
  }
  for (const p of pares) {
    if (p.id === null && livres.length > 0) p.id = livres.shift()!.id;
  }
  const ids: number[] = [];
  for (const p of pares) {
    const q = ctx.supabase.from("saidas_campo");
    if (p.id === null) {
      const { data: nova, error } = await q.insert(linhaDe(p.alvo)).select("id").single<{ id: number }>();
      if (error) return resultado(error, "Não foi possível salvar a saída.");
      ids.push(nova.id);
    } else {
      const { error } = await q.update(linhaDe(p.alvo)).eq("id", p.id).eq("congregacao_id", ctx.congregacao);
      if (error) return resultado(error, "Não foi possível salvar a saída.");
      ids.push(p.id);
    }
  }
  if (livres.length > 0) {
    const { error } = await ctx.supabase
      .from("saidas_campo")
      .delete()
      .in(
        "id",
        livres.map((l) => l.id),
      )
      .eq("congregacao_id", ctx.congregacao);
    if (error) return resultado(error, "Não foi possível salvar a saída.");
  }
  return {
    ...resultado(null, "Não foi possível salvar a saída.", "Saída salva."),
    id: Math.min(...ids),
  };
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
export async function salvarDirigentes(
  semana: unknown,
  dirigentes: unknown,
  encontros: unknown = [],
): Promise<Resultado> {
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
  // Dirigente da saída (de cada encontro com vários grupos): [{encontro_id, dirigente_id}].
  const doEncontro = (Array.isArray(encontros) ? encontros : [])
    .filter((e: Record<string, unknown>) => typeof e?.encontro_id === "string" && UUID.test(e.encontro_id as string))
    .map((e: Record<string, unknown>) => ({
      encontro_id: e.encontro_id as string,
      semana,
      congregacao_id: ctx.congregacao,
      dirigente_id: idOuNulo(e.dirigente_id),
    }));
  if (linhas.length === 0 && doEncontro.length === 0) return { ok: true };
  if (doEncontro.length > 0) {
    const { error } = await ctx.supabase
      .from("encontros_dirigentes")
      .upsert(doEncontro, { onConflict: "encontro_id,semana" });
    if (error) return resultado(error, "Não foi possível salvar os dirigentes.");
  }
  if (linhas.length > 0) {
    const { error } = await ctx.supabase.from("designacoes_campo").upsert(linhas, { onConflict: "saida_id,semana" });
    if (error) return resultado(error, "Não foi possível salvar os dirigentes.");
  }
  return resultado(null, "Não foi possível salvar os dirigentes.", "Dirigentes salvos.");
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
  const { error } = await ctx.supabase.from("grupos_limpeza").insert({
    congregacao_id: ctx.congregacao,
    nome: texto,
    ordem: (ultimo?.ordem ?? 0) + 1,
  });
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
        ? await ctx.supabase.from("limpeza_semanas").upsert(
            {
              congregacao_id: ctx.congregacao,
              semana,
              grupo_id: grupoId as number,
            },
            { onConflict: "congregacao_id,semana" },
          )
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
  return resultado(
    null,
    "",
    `${r.designadas} ${r.designadas === 1 ? "saída designada" : "saídas designadas"}.${aviso}`,
  );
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

// Sorteio --------------------------------------------------------------------

const AREAS_SORTEIO = ["meio_semana", "fim_semana", "indicadores", "campo"];
const MAXIMO_SEMANAS_SORTEIO = 12;

const erroSorteio = (mensagem: string) => ({ ok: false as const, mensagem });

/** Dados para sortear as semanas escolhidas (a tela sorteia e mostra a prévia; nada é salvo). */
export async function carregarSorteio(
  semanas: unknown,
): Promise<{ ok: true; dados: Awaited<ReturnType<typeof carregarDadosSorteio>> } | { ok: false; mensagem: string }> {
  if (
    !Array.isArray(semanas) ||
    semanas.length === 0 ||
    semanas.length > MAXIMO_SEMANAS_SORTEIO ||
    !semanas.every(semanaValida)
  ) {
    return erroSorteio("Escolha de 1 a 12 semanas.");
  }
  const ctx = await contexto();
  if (!ctx) return erroSorteio("Seu cadastro não está ativo.");
  const { data: areas } = await ctx.supabase.rpc("minhas_areas_designacoes");
  if (!Array.isArray(areas) || areas.length === 0) return erroSorteio("Só quem monta as designações faz o sorteio.");
  try {
    return { ok: true, dados: await carregarDadosSorteio(semanas) };
  } catch (e) {
    console.error("Erro ao carregar o sorteio:", e);
    return erroSorteio("Não foi possível carregar as semanas. Tente de novo.");
  }
}

export type DecisaoSorteio = {
  semanas: string[];
  areas: string[];
  manter: boolean;
  incluirIrmas: boolean;
  conferiu: boolean;
  editado: boolean;
  resultado: "aplicado" | "parcial" | "nao_aplicado";
  resumo: {
    semanasAplicadas: number;
    semanasComFalha: number;
    designacoesEditadas: number;
  };
};

/** Guarda no log a decisão sobre a prévia (migração 047). */
export async function registrarAprovacaoSorteio(d: DecisaoSorteio): Promise<Resultado> {
  if (
    !Array.isArray(d?.semanas) ||
    d.semanas.length < 1 ||
    d.semanas.length > MAXIMO_SEMANAS_SORTEIO ||
    !d.semanas.every(semanaValida)
  ) {
    return falha("Semanas inválidas.");
  }
  if (!Array.isArray(d.areas) || d.areas.length < 1 || !d.areas.every((a) => AREAS_SORTEIO.includes(a)))
    return falha("Áreas inválidas.");
  if (!["aplicado", "parcial", "nao_aplicado"].includes(d.resultado)) return falha("Resultado inválido.");
  const ctx = await contexto();
  if (!ctx) return falha("Seu cadastro não está ativo.");
  const inteiro = (v: unknown) =>
    Number.isInteger(v) && (v as number) >= 0 && (v as number) < 10_000 ? (v as number) : 0;
  const { error } = await ctx.supabase.rpc("registrar_aprovacao_sorteio", {
    semanas_sorteadas: d.semanas,
    areas_sorteadas: d.areas,
    opcoes_usadas: {
      manter: d.manter === true,
      incluir_irmas: d.incluirIrmas === true,
    },
    conferiu_previa: d.conferiu === true,
    previa_editada: d.editado === true,
    resultado_final: d.resultado,
    resumo_final: {
      semanas_aplicadas: inteiro(d.resumo?.semanasAplicadas),
      semanas_com_falha: inteiro(d.resumo?.semanasComFalha),
      designacoes_editadas: inteiro(d.resumo?.designacoesEditadas),
    },
  });
  if (error) {
    console.error("Erro ao registrar a aprovação do sorteio:", error);
    return falha(mensagemDoBanco(error, "Não foi possível registrar a aprovação."));
  }
  return { ok: true };
}
