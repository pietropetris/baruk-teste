import "server-only";
import { getPessoa } from "@/lib/pessoa";
import { COLUNAS_SILENCIO, silencioDe, type LinhaSilencio } from "@/lib/notificacoes/silencio";

type Linha = LinhaSilencio & {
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

/**
 * Escolhas de eventos, designações e silêncio da pessoa logada (migração 036).
 * Sem linha gravada, valem os padrões do banco: avisos ligados (eventos 1 dia
 * antes, designações no domingo, ambos às 18h) e sem silêncio.
 */
export async function carregarPreferencias() {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return null;
  const { data, error } = await supabase
    .from("notificacoes_preferencias")
    .select(
      `${COLUNAS_SILENCIO}, eventos_ativo, eventos_lembretes, eventos_horas, designacoes_ativo, designacoes_dia, hora_designacoes, vespera_ativo, hora_vespera, editor_ativo, hora_editor`,
    )
    .eq("pessoa_id", pessoa.id)
    .maybeSingle<Linha>();
  if (error) console.error("Erro ao carregar as preferências de lembretes:", error);
  const { count } = await supabase
    .from("editores_designacoes")
    .select("pessoa_id", { count: "exact", head: true })
    .eq("pessoa_id", pessoa.id);
  return {
    editor: {
      eEditor: (count ?? 0) > 0,
      ativo: data?.editor_ativo ?? true,
      hora: data?.hora_editor ?? 18,
    },
    vespera: {
      ativo: data?.vespera_ativo ?? true,
      hora: data?.hora_vespera ?? 18,
    },
    eventos: {
      ativo: data?.eventos_ativo ?? true,
      lembretes: (data?.eventos_lembretes ?? [1]).map((dias, i) => ({
        dias,
        hora: data?.eventos_horas?.[i] ?? 18,
      })),
    },
    designacoes: {
      ativo: data?.designacoes_ativo ?? true,
      dia: data?.designacoes_dia ?? 0,
      hora: data?.hora_designacoes ?? 18,
    },
    silencio: silencioDe(data),
  };
}
