import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Modelo do S-88 enviado pelo secretário (tabela modelos_formularios,
// migração 019). O bytea chega do banco em texto hexadecimal ("\x2550…").

export type InfoModelo = { nome_arquivo: string | null; enviado_em: string };

/** Dados do modelo (sem o arquivo), ou null se ainda não foi enviado. */
export async function infoModelo(supabase: SupabaseClient, congregacaoId: number): Promise<InfoModelo | null> {
  const { data } = await supabase
    .from("modelos_formularios")
    .select("nome_arquivo, enviado_em")
    .eq("congregacao_id", congregacaoId)
    .eq("formulario", "S-88")
    .maybeSingle<InfoModelo>();
  return data ?? null;
}

export async function lerModelo(supabase: SupabaseClient, congregacaoId: number): Promise<Uint8Array | null> {
  const { data } = await supabase
    .from("modelos_formularios")
    .select("arquivo")
    .eq("congregacao_id", congregacaoId)
    .eq("formulario", "S-88")
    .maybeSingle<{ arquivo: string }>();
  if (!data?.arquivo?.startsWith("\\x")) return null;
  return new Uint8Array(Buffer.from(data.arquivo.slice(2), "hex"));
}

/** Para gravar um arquivo numa coluna bytea pela API. */
export function paraBytea(bytes: Uint8Array): string {
  return `\\x${Buffer.from(bytes).toString("hex")}`;
}
