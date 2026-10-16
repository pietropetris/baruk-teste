import "server-only";
import { deslocarMes, paraData, rotuloMes } from "@/lib/mes";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Funcao } from "@/lib/types";
import { AVISOS, COLUNAS_PREFERENCIAS, escolhasDe, type DefinicaoAviso, type LinhaPreferencias } from "./avisos";
import { configEmail, configPush } from "./config";
import { criarCorreio, enviarEmail, enviarPush, type Aviso, type Correio } from "./envio";

// Lembretes do relatório mensal (só para quem ativou as notificações):
//   dia 1  publicador que ainda não enviou o relatório do mês que fechou
//   dia 5  último aviso a quem ainda não enviou + resumo ao secretário
// Cada pessoa escolhe quais recebe e a que horas (lib/notificacoes/avisos.ts;
// padrão: todos, às 18h). Roda de hora em hora pela rota /api/notificacoes
// (pg_cron, migrações 017 e 018): envia a quem escolheu aquela hora ou uma
// anterior e ainda não recebeu. notificacoes_enviadas impede repetição.

type Tipo = DefinicaoAviso["colunaAtivo"];
type Canal = "push" | "email";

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
  const email = configEmail();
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
  const inscricoes = Map.groupBy(
    (inscricoesRes.data ?? []) as { id: number; pessoa_id: string; endpoint: string; p256dh: string; auth: string }[],
    (i) => i.pessoa_id,
  );
  const preferencias = new Map((preferenciasRes.data ?? []).map((p) => [p.pessoa_id, p]));
  const jaEnviadas = new Set(
    (enviadasRes.data ?? []).map((e) => `${e.pessoa_id}|${e.tipo}|${e.canal}`),
  );
  const nomeMes = rotuloMes(mes).split(" ")[0];
  const correio: Correio | null = email ? criarCorreio(email) : null;

  /** A pessoa quer este aviso e já é a hora dela? */
  function querAgora(p: Pessoa, def: DefinicaoAviso) {
    const escolha = escolhasDe(preferencias.get(p.id) ?? null)[def.chave];
    return escolha.ativo && hora >= escolha.hora;
  }

  /** Marca o envio antes de enviar; devolve false se já tinha sido enviado. */
  async function reservar(pessoaId: string, tipo: Tipo, canal: Canal) {
    if (jaEnviadas.has(`${pessoaId}|${tipo}|${canal}`)) return false;
    const { data, error } = await admin
      .from("notificacoes_enviadas")
      .upsert({ pessoa_id: pessoaId, tipo, referencia: mes, canal }, {
        onConflict: "pessoa_id,tipo,referencia,canal",
        ignoreDuplicates: true,
      })
      .select("id");
    if (error) throw new Error(`Erro ao registrar notificação: ${error.message}`);
    return (data ?? []).length > 0;
  }

  async function desfazerReserva(pessoaId: string, tipo: Tipo, canal: Canal) {
    await admin
      .from("notificacoes_enviadas")
      .delete()
      .match({ pessoa_id: pessoaId, tipo, referencia: mes, canal });
  }

  async function avisar(p: Pessoa, tipo: Tipo, aviso: Aviso) {
    const aparelhos = inscricoes.get(p.id) ?? [];
    if (push && aparelhos.length > 0 && (await reservar(p.id, tipo, "push"))) {
      let entregue = false;
      for (const a of aparelhos) {
        const r = await enviarPush(push, a, aviso);
        if (r === "ok") entregue = true;
        if (r === "expirada") {
          await admin.from("push_inscricoes").delete().eq("id", a.id);
          resultado.inscricoesExpiradas++;
        }
      }
      if (entregue) resultado.push++;
      else {
        resultado.falhas++;
        await desfazerReserva(p.id, tipo, "push");
      }
    }

    // E-mail de login (auth.users), só de quem quer e-mail.
    if (email && correio && p.usuario_id && preferencias.get(p.id)?.email && (await reservar(p.id, tipo, "email"))) {
      const { data } = await admin.auth.admin.getUserById(p.usuario_id);
      const para = data.user?.email;
      if (para && (await enviarEmail(correio, email, para, aviso, origem))) resultado.email++;
      else {
        resultado.falhas++;
        await desfazerReserva(p.id, tipo, "email");
      }
    }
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
        for (const secretario of secretarios) {
          resultado.avisos++;
          await avisar(secretario, tipo, aviso);
        }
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
      resultado.avisos++;
      await avisar(p, tipo, aviso);
    }
  }

  correio?.close();
  return resultado;
}
