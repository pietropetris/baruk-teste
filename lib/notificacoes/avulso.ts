import "server-only";
import { dataAtual, deslocarMes, paraData, rotuloMes } from "@/lib/mes";
import { createAdminClient } from "@/lib/supabase/admin";
import { lerConfigEmail, configPush } from "./config";
import { criarEntrega, type Contagem } from "./entrega";
import type { Aviso } from "./envio";

// Lembrete avulso: o secretário dispara, na hora, um aviso a quem ainda não
// entregou o relatório do mês. Respeita as escolhas de cada pessoa (canais,
// silêncio e pausa; entrega.ts). Cada pessoa recebe no máximo um por dia
// (notificacoes_enviadas, tipo "lembrete_avulso", referência "<mês>@<data>").

export type ResultadoAvulso = {
  /** Quantos ainda não enviaram o relatório. */
  pendentes: number;
  /** Quantos receberam o aviso agora. */
  avisados: number;
  /** Sem login ou sem canal de notificação ativo. */
  semCanal: number;
  /** Já tinham recebido um lembrete avulso hoje, ou estão em silêncio/pausa. */
  jaAvisados: number;
};

export async function dispararLembreteAvulso(
  congregacaoId: number,
  mes: string,
  origem: string,
): Promise<ResultadoAvulso> {
  const hoje = dataAtual();
  const push = configPush();
  const email = await lerConfigEmail();
  const admin = createAdminClient();

  const [pessoasRes, relatoriosRes, inscricoesRes, preferenciasRes, enviadasRes] = await Promise.all([
    admin
      .from("pessoas")
      .select("id, usuario_id")
      .eq("congregacao_id", congregacaoId)
      .eq("ativo", true)
      // Quem foi cadastrado depois do mês não deve o relatório dele.
      .lt("created_at", paraData(deslocarMes(mes, 1)))
      .overrideTypes<{ id: string; usuario_id: string | null }[], { merge: false }>(),
    admin.from("relatorios").select("publicador_id").eq("congregacao_id", congregacaoId).eq("mes", paraData(mes)),
    admin.from("push_inscricoes").select("id, pessoa_id, endpoint, p256dh, auth"),
    admin.from("notificacoes_preferencias").select("pessoa_id, email"),
    admin
      .from("notificacoes_enviadas")
      .select("pessoa_id, tipo, referencia, canal")
      .eq("tipo", "lembrete_avulso")
      .eq("referencia", `${mes}@${hoje}`),
  ]);
  for (const r of [pessoasRes, relatoriosRes, inscricoesRes, preferenciasRes, enviadasRes]) {
    if (r.error) throw new Error(`Erro ao preparar o lembrete avulso: ${r.error.message}`);
  }

  const enviaram = new Set((relatoriosRes.data ?? []).map((r) => r.publicador_id as string));
  const pendentes = (pessoasRes.data ?? []).filter((p) => !enviaram.has(p.id));
  const querEmail = new Set((preferenciasRes.data ?? []).filter((p) => p.email).map((p) => p.pessoa_id as string));
  const comAparelho = new Set((inscricoesRes.data ?? []).map((i) => i.pessoa_id as string));
  const jaEnviadas = new Set(
    (enviadasRes.data ?? []).map((e) => `${e.pessoa_id}|${e.tipo}|${e.referencia}|${e.canal}`),
  );
  const contagem: Contagem = { avisos: 0, push: 0, email: 0, falhas: 0, inscricoesExpiradas: 0 };
  const entrega = criarEntrega({
    admin,
    push,
    email,
    origem,
    inscricoes: inscricoesRes.data ?? [],
    querEmail: (id) => querEmail.has(id),
    jaEnviadas,
    contagem,
  });

  const nomeMes = rotuloMes(mes).split(" ")[0];
  const aviso: Aviso = {
    titulo: `Relatório de ${nomeMes}`,
    texto: `O secretário lembra: seu relatório de ${nomeMes} ainda não foi enviado. Toque para enviar.`,
    caminho: "/publicador",
    marca: "baruk-lembrete-avulso",
  };

  const resultado: ResultadoAvulso = { pendentes: pendentes.length, avisados: 0, semCanal: 0, jaAvisados: 0 };
  try {
    for (const p of pendentes) {
      const temCanal = Boolean(p.usuario_id) && (Boolean(push && comAparelho.has(p.id)) || Boolean(email && querEmail.has(p.id)));
      if (!temCanal) {
        resultado.semCanal++;
        continue;
      }
      if (["push", "email"].some((c) => jaEnviadas.has(`${p.id}|lembrete_avulso|${mes}@${hoje}|${c}`))) {
        resultado.jaAvisados++;
        continue;
      }
      if (await entrega.avisar(p, "lembrete_avulso", `${mes}@${hoje}`, aviso)) resultado.avisados++;
      else resultado.jaAvisados++;
    }
  } finally {
    entrega.fechar();
  }
  return resultado;
}
