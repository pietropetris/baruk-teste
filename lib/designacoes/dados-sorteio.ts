import "server-only";
import { getBaseDesignacoes } from "./dados";
import { estruturaFimPadrao, estruturaMeioPadrao } from "./modelos";
import { saidaValeNaSemana } from "./campo";
import { deslocarSemana } from "./semana";
import { historicoDePartes, type Registro, type SemanaSorteio } from "./sorteio";
import type { Evento, Parte } from "./tipos";

/** Semanas de histórico para equilibrar quem fez há mais tempo. */
const HISTORICO = 26;

type ParteSemana = Parte & { semana: string };

export type DadosSorteio = {
  semanas: SemanaSorteio[];
  /** Semanas cujo meio de semana já foi montado (as outras usam a estrutura padrão). */
  montadas: boolean[];
  /** Designações anteriores à última semana escolhida que não estão entre as escolhidas. */
  historico: Registro[];
};

/**
 * Carrega o necessário para sortear as semanas escolhidas (qualquer conjunto de
 * segundas-feiras, não só seguidas): estrutura e designações de cada uma, e o
 * histórico das outras semanas para equilibrar quem fez há mais tempo.
 */
export async function carregarDadosSorteio(escolhidas: string[]): Promise<DadosSorteio> {
  const base = await getBaseDesignacoes();
  if (!base) throw new Error("Seu cadastro não está ativo.");
  const { supabase, congregacaoId } = base;
  const lista = [...new Set(escolhidas)].sort();
  const primeira = lista[0];
  const ultima = lista[lista.length - 1];
  const inicioHistorico = deslocarSemana(primeira, -HISTORICO);

  const [saidasRes, partesRes, semanasRes, campoRes] = await Promise.all([
    supabase
      .from("saidas_campo")
      .select("id, dirigente_fixo_id, encontro_dirigente_fixo_id, dia_semana, data")
      .eq("congregacao_id", congregacaoId)
      .overrideTypes<{ id: number; dirigente_fixo_id: string | null; encontro_dirigente_fixo_id: string | null; dia_semana: number; data: string | null }[], { merge: false }>(),
    supabase
      .from("partes_reuniao")
      .select("id, semana, reuniao, secao, ordem, tipo, tema, minutos, designado_id, ajudante_id, nome_externo")
      .eq("congregacao_id", congregacaoId)
      .gte("semana", inicioHistorico)
      .lte("semana", ultima)
      .order("ordem")
      .overrideTypes<ParteSemana[], { merge: false }>(),
    supabase
      .from("semanas_reuniao")
      .select("semana, evento, assembleia_data")
      .eq("congregacao_id", congregacaoId)
      .in("semana", lista)
      .overrideTypes<{ semana: string; evento: Evento; assembleia_data: string | null }[], { merge: false }>(),
    supabase
      .from("designacoes_campo")
      .select("saida_id, semana, dirigente_id")
      .eq("congregacao_id", congregacaoId)
      .gte("semana", inicioHistorico)
      .lte("semana", ultima)
      .overrideTypes<{ saida_id: number; semana: string; dirigente_id: string | null }[], { merge: false }>(),
  ]);
  const erro = saidasRes.error ?? partesRes.error ?? semanasRes.error ?? campoRes.error;
  if (erro) throw new Error(`Erro ao carregar as designações: ${erro.message}`);

  // Saída com dirigente fixo (próprio ou da saída que reúne os grupos) não entra no sorteio de dirigentes.
  const saidas = (saidasRes.data ?? []).map((s) => ({ ...s, dirigente_fixo_id: s.dirigente_fixo_id ?? s.encontro_dirigente_fixo_id }));
  const partes = partesRes.data ?? [];
  const campoSalvo = campoRes.data ?? [];
  const eventos = new Map((semanasRes.data ?? []).map((s) => [s.semana, s.evento]));
  const assembleias = new Map((semanasRes.data ?? []).map((s) => [s.semana, s.assembleia_data]));
  const sorteadas = new Set(lista);

  const historico: Registro[] = [
    ...historicoDePartes(partes.filter((p) => !sorteadas.has(p.semana))),
    ...campoSalvo
      .filter((c) => !sorteadas.has(c.semana) && c.dirigente_id)
      .map((c) => ({ semana: c.semana, reuniao: "campo" as const, categoria: "campo", pessoa: c.dirigente_id!, minutos: 0 })),
  ];

  const semanas: SemanaSorteio[] = lista.map((semana) => {
    const evento = eventos.get(semana) ?? "normal";
    const visita = evento === "visita_superintendente";
    const daSemana = partes.filter((p) => p.semana === semana);
    const meio = daSemana.filter((p) => p.reuniao === "meio_semana" && p.secao !== "apoio");
    const fim = daSemana.filter((p) => p.reuniao === "fim_semana" && p.secao !== "apoio");
    const apoio: Record<string, string> = {};
    const contagem: Record<string, number> = {};
    for (const p of daSemana.filter((x) => x.secao === "apoio" && x.designado_id)) {
      const chave = `${p.reuniao}:${p.tipo}`;
      const vaga = contagem[chave] ?? 0;
      contagem[chave] = vaga + 1;
      apoio[`${chave}:${vaga}`] = p.designado_id!;
    }
    const campo: Record<number, string | null> = {};
    const eventoDaSemana = { evento, assembleia_data: assembleias.get(semana) ?? null };
    for (const s of saidas.filter((x) => !x.dirigente_fixo_id)) {
      // Só as saídas que valem na semana (avulsas na própria semana; visita, congresso e assembleia anulam).
      if (!saidaValeNaSemana(s, semana, eventoDaSemana)) continue;
      campo[s.id] = campoSalvo.find((c) => c.saida_id === s.id && c.semana === semana)?.dirigente_id ?? null;
    }
    return {
      semana,
      evento,
      meio: meio.length ? meio : estruturaMeioPadrao(visita),
      fim: fim.length ? fim : estruturaFimPadrao(visita),
      apoio,
      campo,
    };
  });

  return {
    semanas,
    montadas: lista.map((s) => partes.some((p) => p.semana === s && p.reuniao === "meio_semana" && p.secao !== "apoio")),
    historico,
  };
}
