"use server";

import { refresh } from "next/cache";
import { AVISOS, horaValida, type EscolhasAvisos } from "@/lib/notificacoes/avisos";
import { configPush } from "@/lib/notificacoes/config";
import { enviarPush } from "@/lib/notificacoes/envio";
import { getPessoa } from "@/lib/pessoa";
import { createAdminClient } from "@/lib/supabase/admin";

// Ativação das notificações pela própria pessoa: aparelhos (Web Push) e
// lembretes por e-mail. O RLS garante que cada um só mexe no que é seu.

export type Resultado = { ok: true } | { ok: false; mensagem: string };

const falha = (mensagem: string): Resultado => ({ ok: false, mensagem });

type InscricaoJson = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };

function lerInscricao(dados: InscricaoJson) {
  const { endpoint, keys } = dados ?? {};
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || endpoint.length > 1000) return null;
  if (typeof keys?.p256dh !== "string" || typeof keys?.auth !== "string") return null;
  if (keys.p256dh.length > 200 || keys.auth.length > 100) return null;
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

/** Guarda a inscrição deste aparelho (Web Push) para a pessoa logada. */
export async function salvarInscricao(dados: InscricaoJson, aparelho: string): Promise<Resultado> {
  const inscricao = lerInscricao(dados);
  if (!inscricao) return falha("Inscrição inválida.");
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");

  // Um aparelho atende uma pessoa só: se outro login já usava este aparelho
  // (celular compartilhado), a inscrição passa para quem ativou agora.
  await createAdminClient().from("push_inscricoes").delete().eq("endpoint", inscricao.endpoint);

  const { error } = await supabase
    .from("push_inscricoes")
    .insert({ ...inscricao, pessoa_id: pessoa.id, aparelho: aparelho.slice(0, 100) || null });
  if (error) {
    console.error("Erro ao salvar inscrição de notificações:", error);
    return falha("Não foi possível ativar as notificações.");
  }
  refresh();
  return { ok: true };
}

/** Remove a inscrição deste aparelho. */
export async function removerInscricao(endpoint: string): Promise<Resultado> {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");
  const { error } = await supabase.from("push_inscricoes").delete().eq("endpoint", endpoint);
  if (error) return falha("Não foi possível desativar as notificações.");
  refresh();
  return { ok: true };
}

/** Manda uma notificação de teste para este aparelho. */
export async function testarNotificacao(endpoint: string): Promise<Resultado> {
  const config = configPush();
  if (!config) return falha("As notificações não estão configuradas.");
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");
  const { data } = await supabase
    .from("push_inscricoes")
    .select("endpoint, p256dh, auth")
    .eq("endpoint", endpoint)
    .maybeSingle<{ endpoint: string; p256dh: string; auth: string }>();
  if (!data) return falha("Este aparelho não está ativado.");
  const r = await enviarPush(config, data, {
    titulo: "Notificações ativadas",
    texto: "Pronto! Você vai receber os lembretes do relatório neste aparelho.",
    caminho: "/configuracoes",
  });
  return r === "ok" ? { ok: true } : falha("A notificação de teste não foi entregue. Tente ativar de novo.");
}

/** Liga ou desliga os lembretes por e-mail. */
export async function salvarPreferenciaEmail(ativo: boolean): Promise<Resultado> {
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");
  const { error } = await supabase
    .from("notificacoes_preferencias")
    .upsert({ pessoa_id: pessoa.id, email: ativo, atualizado_em: new Date().toISOString() }, { onConflict: "pessoa_id" });
  if (error) {
    console.error("Erro ao salvar preferência de e-mail:", error);
    return falha("Não foi possível salvar a preferência.");
  }
  refresh();
  return { ok: true };
}

/** Grava quais avisos a pessoa quer e a que horas. */
export async function salvarEscolhas(escolhas: EscolhasAvisos): Promise<Resultado> {
  const linha: Record<string, boolean | number> = {};
  for (const a of AVISOS) {
    const e = escolhas?.[a.chave];
    if (!e || typeof e.ativo !== "boolean" || !horaValida(e.hora)) return falha("Escolha inválida.");
    linha[a.colunaAtivo] = e.ativo;
    linha[a.colunaHora] = e.hora;
  }
  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return falha("Seu cadastro não está ativo.");
  const { error } = await supabase
    .from("notificacoes_preferencias")
    .upsert({ pessoa_id: pessoa.id, ...linha, atualizado_em: new Date().toISOString() }, { onConflict: "pessoa_id" });
  if (error) {
    console.error("Erro ao salvar escolhas de notificações:", error);
    return falha("Não foi possível salvar as escolhas.");
  }
  return { ok: true };
}
