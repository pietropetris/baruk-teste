import { canaisNotificacao, configPush } from "@/lib/notificacoes/config";
import { getPessoa } from "@/lib/pessoa";
import { GerenciarNotificacoes } from "./gerenciar";

/**
 * Card Notificações de Configurações. Some quando a instalação não configurou
 * nenhum canal ou quando o login não tem cadastro ativo (quem não tem cadastro
 * não recebe lembretes).
 */
export async function SecaoNotificacoes() {
  const canais = canaisNotificacao();
  if (!canais.push && !canais.email) return null;

  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return null;

  const [claims, preferencia] = await Promise.all([
    supabase.auth.getClaims(),
    supabase
      .from("notificacoes_preferencias")
      .select("email")
      .eq("pessoa_id", pessoa.id)
      .maybeSingle<{ email: boolean }>(),
  ]);

  return (
    <GerenciarNotificacoes
      chavePublica={configPush()?.chavePublica ?? null}
      emailDisponivel={canais.email}
      emailLogin={(claims.data?.claims.email as string | undefined) ?? null}
      emailAtivo={preferencia.data?.email ?? false}
    />
  );
}
