import "server-only";
import { deslocarMes, paraData, rotuloMes } from "@/lib/mes";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Funcao } from "@/lib/types";
import { AVISOS, COLUNAS_PREFERENCIAS, escolhasDe, type DefinicaoAviso, type LinhaPreferencias } from "./avisos";
import { lerConfigEmail, configPush } from "./config";
import { criarEntrega } from "./entrega";
import type { Aviso } from "./envio";

// Lembretes do relatório mensal (só para quem ativou as notificações):
//   dia 1  publicador que ainda não enviou o relatório do mês que fechou
//   dia 5  último aviso a quem ainda não enviou + resumo ao secretário
// Cada pessoa escolhe quais recebe e a que horas (lib/notificacoes/avisos.ts;
// padrão: todos, às 18h). Roda de hora em hora pela rota /api/notificacoes
// (pg_cron, migrações 017 e 018): envia a quem escolheu aquela hora ou uma
// anterior e ainda não recebeu. notificacoes_enviadas impede repetição.

type Pessoa = {
  id: string;
  congregacao_id: number;
  usuario_id: string | null;
  funcoes: Funcao[];
  created_at: string;
};

export type ResultadoEnvio = {
  dia: number;
  hora: number;
  mes: string;
  avisos: number;
  push: number;
  email: number;
  falhas: number;
  inscricoesExpiradas: number;
};

/** Envia os avisos do dia e da hora (Brasília); fora dos dias 1 e 5, nada. */
export async function enviarLembretes(
  dia: number,
  hora: number,
  mesAtual: string,
  origem: string,
): Promise<ResultadoEnvio> {
  const mes = deslocarMes(mesAtual, -1); // relatório do mês que acabou de fechar
  const resultado: ResultadoEnvio = { dia, hora, mes, avisos: 0, push: 0, email: 0, falhas: 0, inscricoesExpiradas: 0 };

  const doDia = AVISOS.filter((a) => a.dia === dia);
  const push = configPush();
  const email = await lerConfigEmail();
  if (doDia.length === 0 || (!push && !email)) return resultado;

  const admin = createAdminClient();
  const [pessoasRes, relatoriosRes, inscricoesRes, preferenciasRes, enviadasRes] = await Promise.all([
    admin
      .from("pessoas")
      .select("id, congregacao_id, usuario_id, funcoes, created_at")
      .eq("ativo", true)
      // Quem foi cadastrado depois do mês não deve o relatório dele.
      .lt("created_at", paraData(mesAtual))
      .overrideTypes<Pessoa[], { merge: false }>(),
    admin.from("relatorios").select("publicador_id").eq("mes", paraData(mes)),
    admin.from("push_inscricoes").select("id, pessoa_id, endpoint, p256dh, auth"),
    admin
      .from("notificacoes_preferencias")
      .select(`pessoa_id, ${COLUNAS_PREFERENCIAS}`)
      .overrideTypes<(LinhaPreferencias & { pessoa_id: string })[], { merge: false }>(),
    admin.from("notificacoes_enviadas").select("pessoa_id, tipo, canal").eq("referencia", mes),
  ]);
  for (const r of [pessoasRes, relatoriosRes, inscricoesRes, preferenciasRes, enviadasRes]) {
    if (r.error) throw new Error(`Erro ao carregar dados das notificações: ${r.error.message}`);
  }

  const pessoas = pessoasRes.data ?? [];
  const enviaram = new Set((relatoriosRes.data ?? []).map((r) => r.publicador_id as string));
  const preferencias = new Map((preferenciasRes.data ?? []).map((p) => [p.pessoa_id, p]));
  const nomeMes = rotuloMes(mes).split(" ")[0];
  const entrega = criarEntrega({
    admin,
    push,
    email,
    origem,
    inscricoes: inscricoesRes.data ?? [],
    querEmail: (id) => Boolean(preferencias.get(id)?.email),
    jaEnviadas: new Set((enviadasRes.data ?? []).map((e) => `${e.pessoa_id}|${e.tipo}|${mes}|${e.canal}`)),
    contagem: resultado,
  });

  /** A pessoa quer este aviso e já é a hora dela? */
  function querAgora(p: Pessoa, def: DefinicaoAviso) {
    const escolha = escolhasDe(preferencias.get(p.id) ?? null)[def.chave];
    return escolha.ativo && hora >= escolha.hora;
  }

  const pendentes = pessoas.filter((p) => !enviaram.has(p.id));

  for (const def of doDia) {
    const tipo = def.colunaAtivo;
    if (def.chave === "resumo") {
      for (const [congregacao, daCongregacao] of Map.groupBy(pessoas, (p) => p.congregacao_id)) {
        const secretarios = daCongregacao.filter((p) => p.funcoes.includes("secretario") && querAgora(p, def));
        if (secretarios.length === 0) continue;
        const faltam = pendentes.filter((p) => p.congregacao_id === congregacao).length;
        const aviso: Aviso = {
          titulo: `Relatórios de ${nomeMes}`,
          texto:
            faltam === 0
              ? `Todos os ${daCongregacao.length} publicadores enviaram o relatório de ${nomeMes}.`
              : `${faltam} de ${daCongregacao.length} ainda não ${faltam === 1 ? "enviou" : "enviaram"} o relatório de ${nomeMes}.`,
          caminho: `/secretario?mes=${mes}`,
        };
        for (const secretario of secretarios) await entrega.avisar(secretario, tipo, mes, aviso);
      }
      continue;
    }

    const aviso: Aviso = {
      titulo: `Relatório de ${nomeMes}`,
      texto:
        def.chave === "dia1"
          ? `Seu relatório de ${nomeMes} está pendente. Toque para enviar.`
          : `Seu relatório de ${nomeMes} ainda não foi enviado.`,
      caminho: "/publicador",
    };
    for (const p of pendentes) {
      if (!p.usuario_id || !querAgora(p, def)) continue; // sem login não há como avisar
      await entrega.avisar(p, tipo, mes, aviso);
    }
  }

  entrega.fechar();
  return resultado;
}
