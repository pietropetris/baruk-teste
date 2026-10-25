import type { NextRequest } from "next/server";
import { lerChaveResposta } from "@/lib/notificacoes/resposta";
import { createAdminClient } from "@/lib/supabase/admin";

// Botões "Já fiz" / "Me lembre de novo" das notificações dos lembretes das
// contas (public/sw.js). Fica fora do login (proxy: /api/notificacoes…):
// quem autoriza é a chave assinada da notificação (lib/notificacoes/resposta.ts),
// que vale só para aquela pessoa, aquele lembrete e aquele ciclo.

export async function POST(request: NextRequest) {
  const corpo = (await request.json().catch(() => null)) as { chave?: unknown; resposta?: unknown } | null;
  const dados = lerChaveResposta(corpo?.chave);
  const resposta = corpo?.resposta;
  if (!dados || (resposta !== "feito" && resposta !== "adiar")) {
    return Response.json({ erro: "Resposta inválida." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: pessoa } = await admin
    .from("pessoas")
    .select("id")
    .eq("id", dados.pessoaId)
    .eq("ativo", true)
    .maybeSingle();
  if (!pessoa) return Response.json({ erro: "Cadastro não está ativo." }, { status: 403 });

  const agora = new Date().toISOString();
  const { error } = await admin
    .from("lembretes_ciclos")
    .upsert(
      {
        pessoa_id: dados.pessoaId,
        tipo: dados.tipo,
        referencia: dados.referencia,
        ...(resposta === "feito" ? { concluido_em: agora } : { adiado_em: agora }),
      },
      { onConflict: "pessoa_id,tipo,referencia" },
    );
  if (error) {
    console.error("[notificações] Erro ao responder lembrete:", error.message);
    return Response.json({ erro: "Não foi possível registrar a resposta." }, { status: 500 });
  }
  return Response.json({ ok: true });
}
