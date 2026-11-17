import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** A instalação ainda não tem administrador (só então /instalar funciona). */
export async function instalacaoVazia(): Promise<boolean> {
  const { count, error } = await createAdminClient()
    .from("administradores")
    .select("usuario_id", { count: "exact", head: true });
  if (error) throw new Error(`Não foi possível consultar a instalação: ${error.message}`);
  return count === 0;
}
