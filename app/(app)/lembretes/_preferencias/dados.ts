import "server-only";
import { getPessoa } from "@/lib/pessoa";
import { COLUNAS_SILENCIO, silencioDe, type LinhaSilencio } from "@/lib/notificacoes/silencio";

type Linha = LinhaSilencio & {
  eventos_ativo: boolean;
  eventos_dias_antes: number;
  hora_eventos: number;
  designacoes_ativo: boolean;
  designacoes_dia: number;
  hora_designacoes: number;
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
      `${COLUNAS_SILENCIO}, eventos_ativo, eventos_dias_antes, hora_eventos, designacoes_ativo, designacoes_dia, hora_designacoes`,
    )
    .eq("pessoa_id", pessoa.id)
    .maybeSingle<Linha>();
  if (error) console.error("Erro ao carregar as preferências de lembretes:", error);
  return {
    eventos: {
      ativo: data?.eventos_ativo ?? true,
      diasAntes: data?.eventos_dias_antes ?? 1,
      hora: data?.hora_eventos ?? 18,
    },
    designacoes: {
      ativo: data?.designacoes_ativo ?? true,
      dia: data?.designacoes_dia ?? 0,
      hora: data?.hora_designacoes ?? 18,
    },
    silencio: silencioDe(data),
  };
}
