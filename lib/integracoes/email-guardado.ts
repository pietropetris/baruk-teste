import "server-only";
import { io } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ConfigEmail } from "@/lib/notificacoes/config";
import { cifrar, cofreDisponivel, decifrar } from "./cofre";

// SMTP informado pelo administrador (/instalar ou /instalacao/integracoes),
// guardado cifrado em integracoes_config (chave "email").

const CHAVE = "email";

/** O SMTP guardado no banco; null se não há, se a chave mudou ou se o cofre está indisponível. */
export async function lerEmailGuardado(): Promise<ConfigEmail | null> {
  if (!cofreDisponivel()) return null;
  // Leitura do banco em tempo de requisição: fora da pré-renderização (cacheComponents).
  await io();
  const { data, error } = await createAdminClient()
    .from("integracoes_config")
    .select("valor_cifrado")
    .eq("chave", CHAVE)
    .maybeSingle<{ valor_cifrado: string }>();
  if (error) {
    // Tabela ainda não migrada (ou banco fora do ar): cai nas variáveis de ambiente.
    console.error("Erro ao ler o SMTP guardado:", error.code, error.message);
    return null;
  }
  if (!data) return null;
  const valor = decifrar<ConfigEmail>(data.valor_cifrado);
  if (!valor) console.error("O SMTP guardado não pôde ser aberto (INSTALACAO_SEGREDO mudou?).");
  return valor;
}

/** Há algo guardado, mesmo que não abra? (a tela avisa quando não abre) */
export async function emailGuardadoExiste(): Promise<boolean> {
  await io();
  const { data } = await createAdminClient().from("integracoes_config").select("chave").eq("chave", CHAVE).maybeSingle();
  return Boolean(data);
}

export async function guardarEmail(config: ConfigEmail, usuarioId: string): Promise<string | null> {
  if (!cofreDisponivel()) return "INSTALACAO_SEGREDO não está definida nesta instalação: não dá para guardar o e-mail pelo painel.";
  const { error } = await createAdminClient()
    .from("integracoes_config")
    .upsert({ chave: CHAVE, valor_cifrado: cifrar(config), atualizado_em: new Date().toISOString(), atualizado_por: usuarioId });
  if (error) {
    console.error("Erro ao guardar o SMTP:", error.code, error.message);
    return "Não foi possível guardar a configuração.";
  }
  return null;
}

export async function removerEmailGuardado(): Promise<string | null> {
  const { error } = await createAdminClient().from("integracoes_config").delete().eq("chave", CHAVE);
  if (error) {
    console.error("Erro ao remover o SMTP guardado:", error.code, error.message);
    return "Não foi possível remover a configuração.";
  }
  return null;
}
