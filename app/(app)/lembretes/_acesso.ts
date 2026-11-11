import "server-only";
import { redirect } from "next/navigation";
import { getAreaLembretes } from "@/lib/notificacoes/servos";
import { getPessoa } from "@/lib/pessoa";

/**
 * Para as páginas da área Lembretes: sem canal de notificação configurado ou
 * sem cadastro, volta para o início. Devolve o que a página precisa.
 */
export async function exigirLembretes() {
  const area = await getAreaLembretes();
  const { supabase, pessoa } = await getPessoa();
  if (!area || !pessoa) redirect("/");
  return { area, supabase, pessoa };
}
