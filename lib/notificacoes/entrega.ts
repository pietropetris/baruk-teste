import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ConfigEmail, ConfigPush } from "./config";
import { dataAtual, horaAtual } from "@/lib/mes";
import { criarCorreio, enviarEmail, enviarPush, type Aviso, type Correio } from "./envio";
import { COLUNAS_SILENCIO, silenciada, silencioDe, type LinhaSilencio, type Silencio } from "./silencio";

// Entrega de um aviso a uma pessoa em todos os canais que ela ativou: Web
// Push nos aparelhos e e-mail do login (se quiser e-mail). Cada envio é
// reservado antes em notificacoes_enviadas (pessoa, tipo, referência, canal),
// o que impede repetição; se falhar, a reserva é desfeita para a próxima
// execução tentar de novo. Quem está em silêncio ou em pausa (migração 036) não
// recebe nada: o aviso nem é reservado, então sai na próxima execução depois
// do silêncio, se o lembrete ainda valer. Comum a todos os lembretes.

type Canal = "push" | "email";

export type Destinatario = { id: string; usuario_id: string | null };

export type Contagem = { avisos: number; push: number; email: number; falhas: number; inscricoesExpiradas: number };

type Inscricao = { id: number; pessoa_id: string; endpoint: string; p256dh: string; auth: string };

export function criarEntrega({
  admin,
  push,
  email,
  origem,
  inscricoes,
  querEmail,
  jaEnviadas,
  contagem,
}: {
  admin: SupabaseClient;
  push: ConfigPush | null;
  email: ConfigEmail | null;
  origem: string;
  inscricoes: Inscricao[];
  /** Pessoas que querem receber por e-mail. */
  querEmail: (pessoaId: string) => boolean;
  /** "pessoa|tipo|referência|canal" já enviados (evita uma consulta por pessoa). */
  jaEnviadas: Set<string>;
  contagem: Contagem;
}) {
  const aparelhosDe = Map.groupBy(inscricoes, (i) => i.pessoa_id);
  const correio: Correio | null = email ? criarCorreio(email) : null;

  // Silêncio de quem usa (carregado uma vez, na primeira necessidade).
  let silencios: Promise<Map<string, Silencio>> | null = null;
  async function emSilencio(pessoaId: string) {
    silencios ??= (async () => {
      const { data, error } = await admin
        .from("notificacoes_preferencias")
        .select(`pessoa_id, ${COLUNAS_SILENCIO}`)
        .or("silencio_ativo.eq.true,pausa_ate.not.is.null")
        .overrideTypes<(LinhaSilencio & { pessoa_id: string })[], { merge: false }>();
      if (error) console.error("[notificações] Erro ao carregar o silêncio:", error.message);
      return new Map((data ?? []).map((l) => [l.pessoa_id, silencioDe(l)]));
    })();
    const s = (await silencios).get(pessoaId);
    return s ? silenciada(s, horaAtual(), dataAtual()) : false;
  }

  /** Marca o envio antes de enviar; devolve false se já tinha sido enviado. */
  async function reservar(pessoaId: string, tipo: string, referencia: string, canal: Canal) {
    if (jaEnviadas.has(`${pessoaId}|${tipo}|${referencia}|${canal}`)) return false;
    const { data, error } = await admin
      .from("notificacoes_enviadas")
      .upsert({ pessoa_id: pessoaId, tipo, referencia, canal }, {
        onConflict: "pessoa_id,tipo,referencia,canal",
        ignoreDuplicates: true,
      })
      .select("id");
    if (error) throw new Error(`Erro ao registrar notificação: ${error.message}`);
    return (data ?? []).length > 0;
  }

  async function desfazerReserva(pessoaId: string, tipo: string, referencia: string, canal: Canal) {
    await admin.from("notificacoes_enviadas").delete().match({ pessoa_id: pessoaId, tipo, referencia, canal });
  }

  /** Envia o aviso; devolve true se chegou por algum canal. */
  async function avisar(p: Destinatario, tipo: string, referencia: string, aviso: Aviso): Promise<boolean> {
    if (await emSilencio(p.id)) return false;
    contagem.avisos++;
    let chegou = false;
    const aparelhos = aparelhosDe.get(p.id) ?? [];
    if (push && aparelhos.length > 0 && (await reservar(p.id, tipo, referencia, "push"))) {
      let entregue = false;
      for (const a of aparelhos) {
        const r = await enviarPush(push, a, aviso);
        if (r === "ok") entregue = true;
        if (r === "expirada") {
          await admin.from("push_inscricoes").delete().eq("id", a.id);
          contagem.inscricoesExpiradas++;
        }
      }
      if (entregue) {
        contagem.push++;
        chegou = true;
      } else {
        contagem.falhas++;
        await desfazerReserva(p.id, tipo, referencia, "push");
      }
    }

    // E-mail de login (auth.users), só de quem quer e-mail.
    if (email && correio && p.usuario_id && querEmail(p.id) && (await reservar(p.id, tipo, referencia, "email"))) {
      const { data } = await admin.auth.admin.getUserById(p.usuario_id);
      const para = data.user?.email;
      if (para && (await enviarEmail(correio, email, para, aviso, origem))) {
        contagem.email++;
        chegou = true;
      } else {
        contagem.falhas++;
        await desfazerReserva(p.id, tipo, referencia, "email");
      }
    }
    return chegou;
  }

  return { avisar, fechar: () => correio?.close() };
}
