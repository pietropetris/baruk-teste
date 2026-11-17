import "server-only";
import { createClient } from "@supabase/supabase-js";

// Cliente com a chave secreta: ignora o RLS e acessa a API de administração
// do Auth (convites, logins). Só pode rodar no servidor — o import acima faz
// o build falhar se este módulo for parar num Client Component.
// Use apenas depois de conferir, com o cliente normal, que o usuário tem permissão.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // SUPABASE_SERVICE_ROLE_KEY é o nome que a integração Vercel + Supabase cria.
  const chave = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) {
    throw new Error("SUPABASE_SECRET_KEY não configurada no ambiente do servidor.");
  }

  return createClient(url, chave, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
