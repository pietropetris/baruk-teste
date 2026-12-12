import "server-only";
import { COLUNAS_EVENTO, horaCurta, MAX_DIAS_ANTES_EVENTO, nomeDoEvento, quandoDoEvento, type Evento } from "@/lib/eventos";
import { saidaValeNaSemana } from "@/lib/designacoes/campo";
import { grupoDaSemana, type GrupoLimpeza } from "@/lib/designacoes/limpeza";
import { diaDaSemana, rotuloSemana, somarDias, segundaDe } from "@/lib/designacoes/semana";
import { ROTULO_PARTE, type TipoParte } from "@/lib/designacoes/tipos";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerConfigEmail, configPush } from "./config";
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

type Pessoa = { id: string; congregacao_id: number; usuario_id: string | null; funcoes: string[] };

type Preferencia = {
  pessoa_id: string;
  email: boolean;
  eventos_ativo: boolean;
  eventos_lembretes: number[];
  eventos_horas: number[];
  designacoes_ativo: boolean;
  designacoes_dia: number;
  hora_designacoes: number;
  vespera_ativo: boolean;
  hora_vespera: number;
  editor_ativo: boolean;
  hora_editor: number;
};

const PADRAO: Omit<Preferencia, "pessoa_id"> = {
  email: false,
  eventos_ativo: true,
  eventos_lembretes: [1],
  eventos_horas: [18],
  designacoes_ativo: true,
  designacoes_dia: 0,
  hora_designacoes: 18,
  vespera_ativo: true,
  hora_vespera: 18,
  editor_ativo: true,
  hora_editor: 18,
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
  const email = await lerConfigEmail();
  if (!push && !email) return resultado;

  const { data: hoje, hora } = emBrasilia(instante);
  const admin = createAdminClient();
  const [pessoasRes, inscricoesRes, preferenciasRes, enviadasRes, eventosRes] = await Promise.all([
    admin
      .from("pessoas")
      .select("id, congregacao_id, usuario_id, funcoes")
      .eq("ativo", true)
      .not("usuario_id", "is", null)
      .overrideTypes<Pessoa[], { merge: false }>(),
    admin.from("push_inscricoes").select("id, pessoa_id, endpoint, p256dh, auth"),
    admin
      .from("notificacoes_preferencias")
      .select(
        "pessoa_id, email, eventos_ativo, eventos_lembretes, eventos_horas, designacoes_ativo, designacoes_dia, hora_designacoes, vespera_ativo, hora_vespera, editor_ativo, hora_editor",
      )
      .overrideTypes<Preferencia[], { merge: false }>(),
    admin
      .from("notificacoes_enviadas")
      .select("pessoa_id, tipo, referencia, canal")
      .in("tipo", ["evento", "designacoes", "designacoes_vespera", "designacoes_editor", "visita_campo", "territorio_registro", "territorio_capitao"])
      .gte("enviada_em", new Date(instante.getTime() - 45 * 86_400_000).toISOString()),
    admin
      .from("eventos_congregacao")
      .select(`congregacao_id, ${COLUNAS_EVENTO}`)
      .gte("data", hoje)
      .lte("data", somarDias(hoje, MAX_DIAS_ANTES_EVENTO))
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
      if (!pref.eventos_ativo || !recebe(p)) continue;
      // Cada lembrete tem a sua antecedência e a sua hora (da mais próxima do evento para a mais distante).
      const dias = pref.eventos_lembretes?.length ? pref.eventos_lembretes : [1];
      const antecedencias = dias
        .map((d, i) => ({ dias: d, hora: pref.eventos_horas?.[i] ?? 18 }))
        .sort((x, y) => x.dias - y.dias);
      for (const e of eventosDe.get(p.congregacao_id) ?? []) {
        // Dos lembretes já vencidos, só vale o mais próximo do evento: quem cadastra um
        // evento em cima da hora não recebe os lembretes antigos de uma vez.
        const vencidos = antecedencias.filter((l) => {
          const dia = somarDias(e.data, -l.dias);
          return dia < hoje || (dia === hoje && hora >= l.hora);
        });
        if (vencidos.length === 0) continue; // ainda não é a hora de avisar
        const dias = vencidos[0].dias;
        if (e.data === hoje && e.hora && Number(e.hora.slice(0, 2)) <= hora) continue; // já começou
        const aviso: Aviso = {
          titulo: nomeDoEvento(e),
          texto: `${quandoDoEvento(e)}${e.observacao ? ` · ${e.observacao}` : ""}`,
          caminho: "/lembretes/eventos",
          marca: `baruk-evento-${e.id}`,
        };
        // O lembrete mais próximo do evento mantém a referência de antes (sem repetir avisos já enviados).
        await entrega.avisar(p, "evento", dias === antecedencias[0].dias ? String(e.id) : `${e.id}:${dias}`, aviso);
      }
    }

    // Designações ---------------------------------------------------------------
    const agora = emHoras(hoje, hora);
    const semanas = [segundaDe(hoje), somarDias(segundaDe(hoje), 7)];
    const [dados, fotos, editoresRes] = await Promise.all([
      carregarDesignacoes(admin, semanas),
      carregarFotos(admin, semanas),
      admin.from("editores_designacoes").select("congregacao_id, pessoa_id"),
    ]);
    if (editoresRes.error) throw new Error(`Erro ao carregar os editores: ${editoresRes.error.message}`);
    const chaveFoto = (pessoaId: string, semana: string) => `${pessoaId}|${semana}`;
    const gravarFoto = async (pessoaId: string, semana: string, itens: string[]) => {
      const { error } = await admin
        .from("designacoes_avisadas")
        .upsert({ pessoa_id: pessoaId, semana, itens, atualizado_em: new Date().toISOString() }, { onConflict: "pessoa_id,semana" });
      if (error) console.error("[notificações] Erro ao guardar as designações avisadas:", error.message);
    };

    // Resumo da semana e, depois dele, aviso de mudança. O resumo sai do horário
    // escolhido até a quarta-feira; depois disso (ou se já foi enviado), qualquer
    // diferença entre as designações de agora e as do último aviso vira um aviso
    // de mudança. Sem aviso anterior de uma semana com resumo já enviado
    // (antes da 037), a foto é só guardada.
    for (const p of pessoas) {
      const pref = prefDe(p.id);
      if (!pref.designacoes_ativo || !recebe(p)) continue;
      for (const semana of semanas) {
        const saida = emHoras(somarDias(semana, pref.designacoes_dia === 0 ? -1 : 0), pref.hora_designacoes);
        if (agora < saida) continue;
        const itens = designacoesDa(dados, p, semana);
        const resumoEnviado = ["push", "email"].some((c) => jaEnviadas.has(`${p.id}|designacoes|${semana}|${c}`));

        if (!resumoEnviado && agora < emHoras(somarDias(semana, 3), 0)) {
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
          if (await entrega.avisar(p, "designacoes", semana, aviso)) await gravarFoto(p.id, semana, itens);
          continue;
        }

        const foto = fotos.get(chaveFoto(p.id, semana));
        if (!foto && resumoEnviado) {
          await gravarFoto(p.id, semana, itens);
          continue;
        }
        const antes = foto ?? [];
        const novas = itens.filter((i) => !antes.includes(i));
        const removidas = antes.filter((i) => !itens.includes(i));
        if (novas.length === 0 && removidas.length === 0) continue;
        const aviso: Aviso = {
          titulo: "Mudança nas suas designações",
          texto: [
            novas.length > 0 ? `Nova: ${novas.join("; ")}` : "",
            removidas.length > 0 ? `Removida: ${removidas.join("; ")}` : "",
          ]
            .filter(Boolean)
            .join(". ")
            .concat("."),
          caminho: `/designacoes?semana=${semana}`,
          marca: "baruk-designacoes-mudanca",
        };
        if (await entrega.avisar(p, "designacoes_mudanca", `${semana}@${hoje}T${hora}`, aviso)) {
          await gravarFoto(p.id, semana, itens);
        }
      }
    }

    // Véspera da saída de campo que a pessoa dirige ---------------------------------
    const amanha = somarDias(hoje, 1);
    const semanaDeAmanha = segundaDe(amanha);
    for (const p of pessoas) {
      const pref = prefDe(p.id);
      if (!pref.vespera_ativo || hora < pref.hora_vespera || !recebe(p)) continue;
      for (const s of saidasDirigidas(dados, p, semanaDeAmanha)) {
        if (diaDaSemana(semanaDeAmanha, s.dia_semana) !== amanha) continue;
        const aviso: Aviso = {
          titulo: "Amanhã você dirige a saída de campo",
          texto: `${DIAS_SEMANA[s.dia_semana % 7]}, ${horaCurta(s.horario)}${
            dados.territorios.has(`${s.id}|${semanaDeAmanha}`) ? ` · ${dados.territorios.get(`${s.id}|${semanaDeAmanha}`)}` : ""
          }.`,
          caminho: dados.territorios.has(`${s.id}|${semanaDeAmanha}`) ? "/campo-territorio" : `/designacoes?semana=${semanaDeAmanha}`,
          marca: `baruk-vespera-${s.id}`,
        };
        await entrega.avisar(p, "designacoes_vespera", `saida-${s.id}-${amanha}`, aviso);
      }
    }

    // Depois da saída: registrar o território trabalhado ---------------------------
    // Sai no dia da saída, duas horas depois do início (nunca antes das 7h nem
    // depois das 22h), e no dia seguinte, se ainda não houver registro.
    const semanasDeHoje = [segundaDe(hoje), segundaDe(somarDias(hoje, -1))];
    for (const p of pessoas) {
      const pref = prefDe(p.id);
      if (!pref.vespera_ativo || !recebe(p)) continue;
      for (const semana of new Set(semanasDeHoje)) {
        for (const s of saidasDirigidas(dados, p, semana)) {
          const chave = `${s.id}|${semana}`;
          if (!dados.territorios.has(chave) || dados.trabalhos.has(chave)) continue;
          const dia = diaDaSemana(semana, s.dia_semana);
          const inicio = Number(s.horario.slice(0, 2));
          const noDia = dia === hoje && hora >= Math.min(Math.max(inicio + 2, 7), 22);
          const noDiaSeguinte = somarDias(dia, 1) === hoje && hora >= 9;
          if (!noDia && !noDiaSeguinte) continue;
          const aviso: Aviso = {
            titulo: "Registre o território trabalhado",
            texto: `${dados.territorios.get(chave)} · saída de ${DIAS_SEMANA[s.dia_semana % 7]}, ${horaCurta(s.horario)}.`,
            caminho: "/campo-territorio",
            marca: `baruk-territorio-${s.id}`,
          };
          await entrega.avisar(p, "territorio_registro", `saida-${s.id}-${dia}`, aviso);
        }
      }
    }

    // Capitães: parte do território compartilhada com a pessoa -------------------------
    const { data: partes, error: erroPartes } = await admin
      .from("territorio_compartilhamentos")
      .select("id, capitao_id, saida_id, semana")
      .in("semana", semanasDeHoje);
    if (erroPartes) throw new Error(`Erro ao carregar os compartilhamentos: ${erroPartes.message}`);
    for (const parte of partes ?? []) {
      const p = pessoas.find((x) => x.id === parte.capitao_id);
      if (!p || !recebe(p)) continue;
      const aviso: Aviso = {
        titulo: "Você é capitão numa saída de campo",
        texto: "O dirigente compartilhou com você uma parte do território. Marque as casas no Baruk.",
        caminho: "/campo-territorio",
        marca: `baruk-capitao-${parte.id}`,
      };
      await entrega.avisar(p, "territorio_capitao", String(parte.id), aviso);
    }

    // Editores: a semana seguinte ainda sem partes das reuniões ----------------
    const proxima = semanas[1];
    const diaDaSemanaHoje = ((new Date(`${hoje}T00:00:00Z`).getUTCDay() + 6) % 7) + 1; // 1 = segunda
    if (diaDaSemanaHoje >= 4) {
      const pessoasPorId = new Map(pessoas.map((p) => [p.id, p]));
      for (const ed of editoresRes.data ?? []) {
        const p = pessoasPorId.get(ed.pessoa_id as string);
        if (!p || p.congregacao_id !== ed.congregacao_id) continue;
        const pref = prefDe(p.id);
        if (!pref.editor_ativo || hora < pref.hora_editor || !recebe(p)) continue;
        const cancelada = dados.eventos.some(
          (e) =>
            e.congregacao_id === p.congregacao_id &&
            e.semana === proxima &&
            ["assembleia", "congresso", "reuniao_especial"].includes(e.evento),
        );
        const montada = dados.partes.some(
          (x) => x.congregacao_id === p.congregacao_id && x.semana === proxima && x.designado_id !== null,
        );
        if (cancelada || montada) continue;
        const aviso: Aviso = {
          titulo: "Semana seguinte sem designações",
          texto: `A semana de ${rotuloSemana(proxima)} ainda não tem partes das reuniões.`,
          caminho: `/designacoes?semana=${proxima}`,
          marca: "baruk-designacoes-editor",
        };
        await entrega.avisar(p, "designacoes_editor", proxima, aviso);
      }
    }

    // SS e editores: semana da visita do superintendente sem a programação de campo ------
    // As saídas normais ficam anuladas na semana; vale a programação específica (saídas avulsas).
    // O aviso sai no dia em que a semana começa (e segue até a programação existir).
    const visitas = dados.eventos.filter((e) => e.semana === semanas[0] && e.evento === "visita_superintendente");
    if (visitas.length > 0) {
      const editoresDe = new Set((editoresRes.data ?? []).map((e) => `${e.congregacao_id}|${e.pessoa_id}`));
      for (const v of visitas) {
        const comProgramacao = dados.saidas.some(
          (x) => x.congregacao_id === v.congregacao_id && x.data && saidaValeNaSemana(x, semanas[0], v),
        );
        if (comProgramacao) continue;
        for (const p of pessoas) {
          if (p.congregacao_id !== v.congregacao_id) continue;
          if (!p.funcoes?.includes("superintendente_servico") && !editoresDe.has(`${p.congregacao_id}|${p.id}`)) continue;
          const pref = prefDe(p.id);
          if (!pref.editor_ativo || hora < pref.hora_editor || !recebe(p)) continue;
          const aviso: Aviso = {
            titulo: "Programação de campo da visita",
            texto: `A semana de ${rotuloSemana(semanas[0])} é a da visita do superintendente. Monte a programação de campo: as saídas normais da semana estão anuladas.`,
            caminho: `/designacoes/campo?semana=${semanas[0]}`,
            marca: "baruk-visita-campo",
          };
          await entrega.avisar(p, "visita_campo", semanas[0], aviso);
        }
      }
    }

    // Fotos de semanas antigas não servem mais.
    await admin.from("designacoes_avisadas").delete().lt("semana", somarDias(semanas[0], -28));
  } finally {
    entrega.fechar();
  }
  return resultado;
}

// Designações da pessoa numa semana -----------------------------------------

type Admin = ReturnType<typeof createAdminClient>;

type DadosDesignacoes = {
  partes: { congregacao_id: number; semana: string; reuniao: string; tipo: TipoParte; designado_id: string | null; ajudante_id: string | null }[];
  saidas: {
    id: number;
    congregacao_id: number;
    dia_semana: number;
    horario: string;
    dirigente_fixo_id: string | null;
    /** Saídas de grupos que se reúnem juntos (migração 051). */
    encontro_id: string | null;
    encontro_dirigente_fixo_id: string | null;
    /** Saída avulsa (migração 054). */
    data: string | null;
  }[];
  dirigentes: { saida_id: number; semana: string; dirigente_id: string | null }[];
  /** Dirigente da semana de cada saída que reúne vários grupos. */
  encontros: { encontro_id: string; semana: string; dirigente_id: string | null }[];
  grupos: (GrupoLimpeza & { congregacao_id: number })[];
  membros: { pessoa_id: string; grupo_id: number }[];
  inicios: Map<number, string>;
  excecoes: { congregacao_id: number; semana: string; grupo_id: number }[];
  eventos: { congregacao_id: number; semana: string; evento: string; assembleia_data: string | null }[];
  /** Território designado a cada saída/semana, com o rótulo pronto ("Território 12 · Quadra 3"). */
  territorios: Map<string, string>;
  /** Saídas/semanas que já têm trabalho registrado. */
  trabalhos: Set<string>;
};

async function carregarDesignacoes(admin: Admin, semanas: string[]): Promise<DadosDesignacoes> {
  const [partes, saidas, dirigentes, encontros, grupos, membros, config, excecoes, eventos, desigTerr, terrs, divs, trabs, semCampo] = await Promise.all([
    admin.from("partes_reuniao").select("congregacao_id, semana, reuniao, tipo, designado_id, ajudante_id").in("semana", semanas),
    admin.from("saidas_campo").select("id, congregacao_id, dia_semana, horario, dirigente_fixo_id, encontro_id, encontro_dirigente_fixo_id, data"),
    admin.from("designacoes_campo").select("saida_id, semana, dirigente_id").in("semana", semanas),
    admin.from("encontros_dirigentes").select("encontro_id, semana, dirigente_id").in("semana", semanas),
    admin.from("grupos_limpeza").select("id, congregacao_id, nome, ordem"),
    admin.from("grupos_limpeza_membros").select("pessoa_id, grupo_id"),
    admin.from("limpeza_config").select("congregacao_id, semana_inicio"),
    admin.from("limpeza_semanas").select("congregacao_id, semana, grupo_id").in("semana", semanas),
    admin.from("semanas_reuniao").select("congregacao_id, semana, evento, assembleia_data").in("semana", semanas),
    admin.from("territorio_designacoes").select("saida_id, semana, territorio_id, divisao_id").in("semana", semanas),
    admin.from("territorios").select("id, numero"),
    admin.from("territorio_divisoes").select("id, nome"),
    admin.from("territorio_trabalhos").select("saida_id, semana").in("semana", semanas),
    admin.from("territorio_sem_campo").select("saida_id, semana").in("semana", semanas),
  ]);
  for (const r of [partes, saidas, dirigentes, encontros, grupos, membros, config, excecoes, eventos, desigTerr, terrs, divs, trabs, semCampo]) {
    if (r.error) throw new Error(`Erro ao carregar as designações: ${r.error.message}`);
  }
  return {
    partes: (partes.data ?? []) as DadosDesignacoes["partes"],
    saidas: saidas.data ?? [],
    dirigentes: dirigentes.data ?? [],
    encontros: encontros.data ?? [],
    grupos: grupos.data ?? [],
    membros: membros.data ?? [],
    inicios: new Map((config.data ?? []).map((c) => [c.congregacao_id as number, c.semana_inicio as string])),
    excecoes: excecoes.data ?? [],
    eventos: eventos.data ?? [],
    territorios: new Map(
      (desigTerr.data ?? []).map((d) => {
        const numero = terrs.data?.find((t) => t.id === d.territorio_id)?.numero;
        const divisao = d.divisao_id ? divs.data?.find((v) => v.id === d.divisao_id)?.nome : null;
        return [`${d.saida_id}|${d.semana}`, `Território ${numero ?? ""}${divisao ? ` · ${divisao}` : ""}`.trim()];
      }),
    ),
    // "Não houve campo" também encerra o aviso para registrar o território.
    trabalhos: new Set([...(trabs.data ?? []), ...(semCampo.data ?? [])].map((t) => `${t.saida_id}|${t.semana}`)),
  };
}

const REUNIAO: Record<string, string> = { meio_semana: "meio de semana", fim_semana: "fim de semana" };

/** Saídas de campo que a pessoa dirige numa semana (dirigente da semana ou fixo). */
function saidasDirigidas(d: DadosDesignacoes, p: Pessoa, semana: string) {
  return d.saidas.filter((s) => {
    if (s.congregacao_id !== p.congregacao_id) return false;
    // Saída anulada na semana (visita, congresso, assembleia) ou avulsa de outra semana: sem aviso.
    const evento = d.eventos.find((e) => e.congregacao_id === s.congregacao_id && e.semana === semana);
    if (!saidaValeNaSemana(s, semana, evento ?? null)) return false;
    const especifica = d.dirigentes.find((x) => x.saida_id === s.id && x.semana === semana);
    // Como o banco (dirigente_efetivo): o da saída (ou da semana) e, sem ele, o dirigente da saída que reúne os grupos.
    const proprio = especifica ? especifica.dirigente_id : s.dirigente_fixo_id;
    const doEncontro = s.encontro_id
      ? (d.encontros.find((x) => x.encontro_id === s.encontro_id && x.semana === semana)?.dirigente_id ?? null)
      : null;
    return (proprio ?? doEncontro ?? s.encontro_dirigente_fixo_id) === p.id;
  });
}

/** Designações já avisadas a cada pessoa ("pessoa|semana" → itens; migração 037). */
async function carregarFotos(admin: Admin, semanas: string[]): Promise<Map<string, string[]>> {
  const { data, error } = await admin.from("designacoes_avisadas").select("pessoa_id, semana, itens").in("semana", semanas);
  if (error) throw new Error(`Erro ao carregar as designações avisadas: ${error.message}`);
  return new Map((data ?? []).map((f) => [`${f.pessoa_id}|${f.semana}`, f.itens as string[]]));
}

function designacoesDa(d: DadosDesignacoes, p: Pessoa, semana: string): string[] {
  const itens: string[] = [];

  for (const x of d.partes) {
    if (x.congregacao_id !== p.congregacao_id || x.semana !== semana) continue;
    const parte = ROTULO_PARTE[x.tipo] ?? x.tipo;
    const reuniao = REUNIAO[x.reuniao] ?? x.reuniao;
    if (x.designado_id === p.id) itens.push(`${parte} (${reuniao})`);
    if (x.ajudante_id === p.id) itens.push(`${parte}, como ${x.tipo === "estudo_biblico" ? "leitor" : "ajudante"} (${reuniao})`);
  }

  for (const s of saidasDirigidas(d, p, semana)) {
    itens.push(`Dirigir a saída de campo (${DIAS_SEMANA[s.dia_semana % 7]}, ${horaCurta(s.horario)})`);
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
