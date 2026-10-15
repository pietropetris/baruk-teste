import type { createClient } from "@/lib/supabase/server";
import { paraData } from "@/lib/mes";
import type { DadosS21, Designacao, TipoServico } from "@/lib/types";

// Dados comuns às exportações dos Registros de Publicador (S-21 em PDF, CSV e
// JSON): pessoas escolhidas, relatórios e observações do secretário no período.

export type PessoaExportada = DadosS21 & {
  id: string;
  nome: string;
  designacao: Designacao;
  pioneiro_regular: boolean;
  pioneiro_especial: boolean;
  missionario_campo: boolean;
  grupo_id: number | null;
  ativo: boolean;
};

export type RelatorioExportado = {
  /** "YYYY-MM" */
  mes: string;
  tipo_servico: TipoServico;
  horas: number;
  horas_abono: number;
  estudos: number;
  participou_ministerio: boolean;
  observacoes: string | null;
  enviado_em: string;
};

export type DadosExportacao = {
  congregacao: { id: number; nome: string };
  /** Anos de serviço (início), inclusive. */
  de: number;
  ate: number;
  grupos: Map<number, string>;
  pessoas: (PessoaExportada & {
    relatorios: RelatorioExportado[];
    /** Observações do secretário por mês ("YYYY-MM"). */
    observacoes: Map<string, string>;
  })[];
};

type Cliente = Awaited<ReturnType<typeof createClient>>;

export type Selecao = { todas: true } | { todas: false; ids: string[] };

/** Carrega os dados; devolve uma mensagem de erro (string) em caso de falha. */
export async function carregarDadosExportacao(
  supabase: Cliente,
  congregacaoId: number,
  selecao: Selecao,
  de: number,
  ate: number,
): Promise<DadosExportacao | string> {
  let consulta = supabase
    .from("pessoas")
    .select(
      "id, nome, designacao, pioneiro_regular, pioneiro_especial, missionario_campo, sexo, esperanca, data_nascimento, data_batismo, grupo_id, ativo",
    )
    .eq("congregacao_id", congregacaoId)
    .order("nome");
  consulta = selecao.todas ? consulta.eq("ativo", true) : consulta.in("id", selecao.ids);
  const [pessoasRes, congregacaoRes, gruposRes] = await Promise.all([
    consulta.overrideTypes<PessoaExportada[], { merge: false }>(),
    supabase.from("congregacoes").select("id, nome").eq("id", congregacaoId).maybeSingle<{ id: number; nome: string }>(),
    supabase
      .from("grupos")
      .select("id, nome")
      .eq("congregacao_id", congregacaoId)
      .overrideTypes<{ id: number; nome: string }[], { merge: false }>(),
  ]);
  if (pessoasRes.error || congregacaoRes.error || gruposRes.error) return "Não foi possível carregar as pessoas.";
  const pessoas = pessoasRes.data ?? [];
  if (pessoas.length === 0) return "Nenhuma pessoa encontrada.";

  const inicio = paraData(`${de}-09`);
  const fim = paraData(`${ate + 1}-08`);
  const ids = pessoas.map((p) => p.id);

  const [relatoriosRes, observacoesRes] = await Promise.all([
    supabase
      .from("relatorios")
      .select(
        "publicador_id, mes, tipo_servico, horas, horas_abono, estudos, participou_ministerio, observacoes, enviado_em",
      )
      .in("publicador_id", ids)
      .gte("mes", inicio)
      .lte("mes", fim)
      .order("mes")
      .overrideTypes<(RelatorioExportado & { publicador_id: string })[], { merge: false }>(),
    supabase
      .from("observacoes_registro")
      .select("publicador_id, mes, texto")
      .in("publicador_id", ids)
      .gte("mes", inicio)
      .lte("mes", fim)
      .overrideTypes<{ publicador_id: string; mes: string; texto: string }[], { merge: false }>(),
  ]);
  if (relatoriosRes.error || observacoesRes.error) return "Não foi possível carregar os relatórios.";

  const relatoriosPor = Map.groupBy(relatoriosRes.data ?? [], (r) => r.publicador_id);
  const observacoesPor = Map.groupBy(observacoesRes.data ?? [], (o) => o.publicador_id);

  return {
    congregacao: congregacaoRes.data ?? { id: congregacaoId, nome: "Congregação" },
    de,
    ate,
    grupos: new Map((gruposRes.data ?? []).map((g) => [g.id, g.nome])),
    pessoas: pessoas.map((p) => ({
      ...p,
      relatorios: (relatoriosPor.get(p.id) ?? []).map((r) => ({ ...r, mes: r.mes.slice(0, 7) })),
      observacoes: new Map((observacoesPor.get(p.id) ?? []).map((o) => [o.mes.slice(0, 7), o.texto])),
    })),
  };
}
