import "server-only";
import { COLUNAS_EVENTO, dataCurta, horaCurta, nomeDoEvento, type Evento } from "@/lib/eventos";
import { grupoDaSemana, type GrupoLimpeza } from "@/lib/designacoes/limpeza";
import { somarDias, segundaDe } from "@/lib/designacoes/semana";
import { ROTULO_PARTE, type TipoParte } from "@/lib/designacoes/tipos";
import { createAdminClient } from "@/lib/supabase/admin";
import { configEmail, configPush } from "./config";
import { criarEntrega, type Contagem } from "./entrega";
import type { Aviso } from "./envio";

// Avisos da agenda (migração 036), na mesma rota de hora em hora:
//  - Eventos da congregação: cada pessoa escolhe quantos dias antes e a que
//    horas (padrão: 1 dia antes, 18h).
//  - Designações: um resumo por semana com as partes das reuniões, a
//    dirigência da saída de campo e a limpeza da pessoa. Ela escolhe domingo
//    (semana seguinte) ou segunda (semana atual) e a hora (padrão: domingo, 18h).
// Quem estiver em silêncio ou pausa não recebe (entrega.ts); o aviso sai na
// primeira execução depois disso, enquanto ainda valer. notificacoes_enviadas
// impede repetição (tipos "evento" e "designacoes").

type Pessoa = { id: string; congregacao_id: number; usuario_id: string | null };

type Preferencia = {
  pessoa_id: string;
  email: boolean;
  eventos_ativo: boolean;
  eventos_dias_antes: number;
  hora_eventos: number;
  designacoes_ativo: boolean;
  designacoes_dia: number;
  hora_designacoes: number;
};

const PADRAO: Omit<Preferencia, "pessoa_id"> = {
  email: false,
  eventos_ativo: true,
  eventos_dias_antes: 1,
  hora_eventos: 18,
  designacoes_ativo: true,
  designacoes_dia: 0,
  hora_designacoes: 18,
};

const FUSO = "America/Sao_Paulo";
const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Data ("AAAA-MM-DD") e hora cheia no horário de Brasília. */
function emBrasilia(instante: Date): { data: string; hora: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: FUSO,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(instante)
      .map((x) => [x.type, x.value]),
  );
  return { data: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

const emHoras = (data: string, hora: number) => {
  const [a, m, d] = data.split("-").map(Number);
  return Date.UTC(a, m - 1, d, hora) / 3_600_000;
};

export type ResultadoAgenda = Contagem;

export async function enviarAgenda(instante: Date, origem: string): Promise<ResultadoAgenda> {
  const resultado: Contagem = { avisos: 0, push: 0, email: 0, falhas: 0, inscricoesExpiradas: 0 };
  const push = configPush();
  const email = configEmail();
  if (!push && !email) return resultado;

  const { data: hoje, hora } = emBrasilia(instante);
  const admin = createAdminClient();
  const [pessoasRes, inscricoesRes, preferenciasRes, enviadasRes, eventosRes] = await Promise.all([
    admin
      .from("pessoas")
      .select("id, congregacao_id, usuario_id")
      .eq("ativo", true)
      .not("usuario_id", "is", null)
      .overrideTypes<Pessoa[], { merge: false }>(),
    admin.from("push_inscricoes").select("id, pessoa_id, endpoint, p256dh, auth"),
    admin
      .from("notificacoes_preferencias")
      .select(
        "pessoa_id, email, eventos_ativo, eventos_dias_antes, hora_eventos, designacoes_ativo, designacoes_dia, hora_designacoes",
      )
      .overrideTypes<Preferencia[], { merge: false }>(),
    admin
      .from("notificacoes_enviadas")
      .select("pessoa_id, tipo, referencia, canal")
      .in("tipo", ["evento", "designacoes"])
      .gte("enviada_em", new Date(instante.getTime() - 45 * 86_400_000).toISOString()),
    admin
      .from("eventos_congregacao")
      .select(`congregacao_id, ${COLUNAS_EVENTO}`)
      .gte("data", hoje)
      .lte("data", somarDias(hoje, 7))
      .overrideTypes<(Evento & { congregacao_id: number })[], { merge: false }>(),
  ]);
  for (const r of [pessoasRes, inscricoesRes, preferenciasRes, enviadasRes, eventosRes]) {
    if (r.error) throw new Error(`Erro ao carregar dados da agenda: ${r.error.message}`);
  }

  const pessoas = pessoasRes.data ?? [];
  const preferencias = new Map((preferenciasRes.data ?? []).map((p) => [p.pessoa_id, p]));
  const prefDe = (id: string): Preferencia => preferencias.get(id) ?? { pessoa_id: id, ...PADRAO };
  const jaEnviadas = new Set((enviadasRes.data ?? []).map((e) => `${e.pessoa_id}|${e.tipo}|${e.referencia}|${e.canal}`));
  const comAparelho = new Set((inscricoesRes.data ?? []).map((i) => i.pessoa_id as string));
  const entrega = criarEntrega({
    admin,
    push,
    email,
    origem,
    inscricoes: inscricoesRes.data ?? [],
    querEmail: (id) => prefDe(id).email,
    jaEnviadas,
    contagem: resultado,
  });
  // Sem aparelho ativo nem e-mail, não há como avisar.
  const recebe = (p: Pessoa) => Boolean(push && comAparelho.has(p.id)) || Boolean(email && prefDe(p.id).email);

  try {
    // Eventos -----------------------------------------------------------------
    const eventosDe = Map.groupBy(eventosRes.data ?? [], (e) => e.congregacao_id);
    for (const p of pessoas) {
      const pref = prefDe(p.id);
      if (!pref.eventos_ativo || hora < pref.hora_eventos || !recebe(p)) continue;
      for (const e of eventosDe.get(p.congregacao_id) ?? []) {
        if (somarDias(e.data, -pref.eventos_dias_antes) > hoje) continue; // ainda não é a hora de avisar
        if (e.data === hoje && Number(e.hora.slice(0, 2)) <= hora) continue; // já começou
        const aviso: Aviso = {
          titulo: nomeDoEvento(e),
          texto: `${dataCurta(e.data)} às ${horaCurta(e.hora)}${e.observacao ? ` · ${e.observacao}` : ""}`,
          caminho: "/lembretes/eventos",
          marca: `baruk-evento-${e.id}`,
        };
        await entrega.avisar(p, "evento", String(e.id), aviso);
      }
    }

    // Designações ---------------------------------------------------------------
    const agora = emHoras(hoje, hora);
    const semanas = [segundaDe(hoje), somarDias(segundaDe(hoje), 7)];
    // Janela de cada pessoa: do horário escolhido até a quarta-feira da semana.
    const candidatos = pessoas.flatMap((p) => {
      const pref = prefDe(p.id);
      if (!pref.designacoes_ativo || !recebe(p)) return [];
      return semanas
        .filter((semana) => {
          const saida = emHoras(somarDias(semana, pref.designacoes_dia === 0 ? -1 : 0), pref.hora_designacoes);
          return agora >= saida && agora < emHoras(somarDias(semana, 3), 0);
        })
        .filter((semana) => !["push", "email"].some((c) => jaEnviadas.has(`${p.id}|designacoes|${semana}|${c}`)))
        .map((semana) => ({ p, semana }));
    });
    if (candidatos.length > 0) {
      const dados = await carregarDesignacoes(admin, [...new Set(candidatos.map((c) => c.semana))]);
      for (const { p, semana } of candidatos) {
        const itens = designacoesDa(dados, p, semana);
        if (itens.length === 0) continue;
        const n = itens.length;
        const aviso: Aviso = {
          titulo: "Suas designações da semana",
          texto:
            n === 1
              ? itens[0]
              : `${n} designações: ${itens.slice(0, 3).join("; ")}${n > 3 ? ` e mais ${n - 3}` : ""}.`,
          caminho: `/designacoes?semana=${semana}`,
          marca: "baruk-designacoes",
        };
        await entrega.avisar(p, "designacoes", semana, aviso);
      }
    }
  } finally {
    entrega.fechar();
  }
  return resultado;
}

// Designações da pessoa numa semana -----------------------------------------

type Admin = ReturnType<typeof createAdminClient>;

type DadosDesignacoes = {
  partes: { congregacao_id: number; semana: string; reuniao: string; tipo: TipoParte; designado_id: string | null; ajudante_id: string | null }[];
  saidas: { id: number; congregacao_id: number; dia_semana: number; horario: string; dirigente_fixo_id: string | null }[];
  dirigentes: { saida_id: number; semana: string; dirigente_id: string | null }[];
  grupos: (GrupoLimpeza & { congregacao_id: number })[];
  membros: { pessoa_id: string; grupo_id: number }[];
  inicios: Map<number, string>;
  excecoes: { congregacao_id: number; semana: string; grupo_id: number }[];
};

async function carregarDesignacoes(admin: Admin, semanas: string[]): Promise<DadosDesignacoes> {
  const [partes, saidas, dirigentes, grupos, membros, config, excecoes] = await Promise.all([
    admin.from("partes_reuniao").select("congregacao_id, semana, reuniao, tipo, designado_id, ajudante_id").in("semana", semanas),
    admin.from("saidas_campo").select("id, congregacao_id, dia_semana, horario, dirigente_fixo_id"),
    admin.from("designacoes_campo").select("saida_id, semana, dirigente_id").in("semana", semanas),
    admin.from("grupos_limpeza").select("id, congregacao_id, nome, ordem"),
    admin.from("grupos_limpeza_membros").select("pessoa_id, grupo_id"),
    admin.from("limpeza_config").select("congregacao_id, semana_inicio"),
    admin.from("limpeza_semanas").select("congregacao_id, semana, grupo_id").in("semana", semanas),
  ]);
  for (const r of [partes, saidas, dirigentes, grupos, membros, config, excecoes]) {
    if (r.error) throw new Error(`Erro ao carregar as designações: ${r.error.message}`);
  }
  return {
    partes: (partes.data ?? []) as DadosDesignacoes["partes"],
    saidas: saidas.data ?? [],
    dirigentes: dirigentes.data ?? [],
    grupos: grupos.data ?? [],
    membros: membros.data ?? [],
    inicios: new Map((config.data ?? []).map((c) => [c.congregacao_id as number, c.semana_inicio as string])),
    excecoes: excecoes.data ?? [],
  };
}

const REUNIAO: Record<string, string> = { meio_semana: "meio de semana", fim_semana: "fim de semana" };

function designacoesDa(d: DadosDesignacoes, p: Pessoa, semana: string): string[] {
  const itens: string[] = [];

  for (const x of d.partes) {
    if (x.congregacao_id !== p.congregacao_id || x.semana !== semana) continue;
    const parte = ROTULO_PARTE[x.tipo] ?? x.tipo;
    const reuniao = REUNIAO[x.reuniao] ?? x.reuniao;
    if (x.designado_id === p.id) itens.push(`${parte} (${reuniao})`);
    if (x.ajudante_id === p.id) itens.push(`${parte}, como ${x.tipo === "estudo_biblico" ? "leitor" : "ajudante"} (${reuniao})`);
  }

  for (const s of d.saidas) {
    if (s.congregacao_id !== p.congregacao_id) continue;
    const especifica = d.dirigentes.find((x) => x.saida_id === s.id && x.semana === semana);
    const dirigente = especifica ? especifica.dirigente_id : s.dirigente_fixo_id;
    if (dirigente === p.id) itens.push(`Dirigir a saída de campo (${DIAS_SEMANA[s.dia_semana % 7]}, ${horaCurta(s.horario)})`);
  }

  const meuGrupo = d.membros.find((m) => m.pessoa_id === p.id)?.grupo_id;
  if (meuGrupo !== undefined) {
    const daCongregacao = d.grupos.filter((g) => g.congregacao_id === p.congregacao_id);
    const excecoes = new Map(
      d.excecoes.filter((e) => e.congregacao_id === p.congregacao_id).map((e) => [e.semana, e.grupo_id]),
    );
    const { grupo } = grupoDaSemana(daCongregacao, d.inicios.get(p.congregacao_id) ?? null, excecoes, semana);
    if (grupo && grupo.id === meuGrupo) itens.push(`Limpeza do Salão (${grupo.nome})`);
  }
  return itens;
}
