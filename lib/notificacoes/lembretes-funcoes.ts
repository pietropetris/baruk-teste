import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Funcao, FuncaoServo } from "@/lib/types";
import { configEmail, configPush } from "./config";
import { criarEntrega, type Contagem } from "./entrega";
import type { Aviso } from "./envio";
import {
  LEMBRETES,
  chaveHora,
  cicloAtual,
  configPadrao,
  deveAvisar,
  papelLembrete,
  caminhoDoLembrete,
  relogio,
  servoComArea,
  textoLembrete,
  type ConfigLembrete,
  type EstadoCiclo,
} from "./funcoes";
import { criarChaveResposta } from "./resposta";

// Lembretes das funções (migrações 022 e 023): depósito semanal (servo de
// contas), fechamento mensal (servo de contas, administrador da conta
// bancária, secretário; coordenador com um aviso só), auditoria trimestral
// (servo de contas, secretário, coordenador) e inventário mensal de
// publicações (servo de publicações). Roda junto com os do relatório, de hora
// em hora (/api/notificacoes). Regras dos horários em funcoes.ts; a
// pessoa responde pelos botões da notificação ou em Configurações.

export type ResultadoFuncoes = Contagem & { agora: string };

type Pessoa = { id: string; congregacao_id: number; usuario_id: string | null; funcoes: Funcao[] };
type Servo = { congregacao_id: number; funcao: FuncaoServo; pessoa_id: string; designado_em: string };
export type LinhaLembrete = ConfigLembrete & { pessoa_id: string; tipo: string; ativado_em: string };
type LinhaCiclo = {
  pessoa_id: string;
  tipo: string;
  referencia: string;
  ultimo_envio: string | null;
  adiado_em: string | null;
  concluido_em: string | null;
};

export const COLUNAS_LEMBRETE = "pessoa_id, tipo, ativo, dia, hora, extras, insistir, insistencia, ativado_em";
export const COLUNAS_CICLO = "pessoa_id, tipo, referencia, ultimo_envio, adiado_em, concluido_em";

export const estadoDe = (c: LinhaCiclo | undefined): EstadoCiclo | null =>
  c ? { ultimoEnvio: c.ultimo_envio, adiadoEm: c.adiado_em, concluidoEm: c.concluido_em } : null;

const TIPOS_FUNCOES = LEMBRETES.map((l) => l.tipo);

export async function enviarLembretesFuncoes(instante: Date, origem: string): Promise<ResultadoFuncoes> {
  const agora = relogio(instante);
  const resultado: ResultadoFuncoes = {
    agora: chaveHora(agora),
    avisos: 0,
    push: 0,
    email: 0,
    falhas: 0,
    inscricoesExpiradas: 0,
  };
  const push = configPush();
  const email = configEmail();
  if (!push && !email) return resultado;

  const admin = createAdminClient();
  const hora = chaveHora(agora);
  // Ciclos de até ~7 meses atrás bastam (o mais longo é o trimestre).
  const desde = new Date(instante.getTime() - 220 * 24 * 3_600_000).toISOString().slice(0, 7);
  const [pessoasRes, servosRes, lembretesRes, ciclosRes, inscricoesRes, preferenciasRes, enviadasRes] =
    await Promise.all([
      admin
        .from("pessoas")
        .select("id, congregacao_id, usuario_id, funcoes")
        .eq("ativo", true)
        .not("usuario_id", "is", null)
        .overrideTypes<Pessoa[], { merge: false }>(),
      admin
        .from("servos_designados")
        .select("congregacao_id, funcao, pessoa_id, designado_em")
        .overrideTypes<Servo[], { merge: false }>(),
      admin.from("lembretes_funcao").select(COLUNAS_LEMBRETE).overrideTypes<LinhaLembrete[], { merge: false }>(),
      admin
        .from("lembretes_ciclos")
        .select(COLUNAS_CICLO)
        .gte("referencia", desde)
        .overrideTypes<LinhaCiclo[], { merge: false }>(),
      admin.from("push_inscricoes").select("id, pessoa_id, endpoint, p256dh, auth"),
      admin.from("notificacoes_preferencias").select("pessoa_id, email, lembretes_area_propria"),
      admin
        .from("notificacoes_enviadas")
        .select("pessoa_id, tipo, referencia, canal")
        .in("tipo", TIPOS_FUNCOES)
        .like("referencia", `%@${hora}`),
    ]);
  for (const r of [pessoasRes, servosRes, lembretesRes, ciclosRes, inscricoesRes, preferenciasRes, enviadasRes]) {
    if (r.error) throw new Error(`Erro ao carregar os lembretes das funções: ${r.error.message}`);
  }

  const servosDe = Map.groupBy(servosRes.data ?? [], (s) => s.pessoa_id);
  const lembretes = new Map((lembretesRes.data ?? []).map((l) => [`${l.pessoa_id}|${l.tipo}`, l]));
  const ciclos = new Map((ciclosRes.data ?? []).map((c) => [`${c.pessoa_id}|${c.tipo}|${c.referencia}`, c]));
  const querEmail = new Set((preferenciasRes.data ?? []).filter((p) => p.email).map((p) => p.pessoa_id as string));
  // Áreas próprias escolhidas (migração 024): a notificação abre a área, não Configurações.
  const areasDe = new Map(
    (preferenciasRes.data ?? []).map((p) => [
      p.pessoa_id as string,
      ((p.lembretes_area_propria as string[] | null) ?? []).filter(servoComArea),
    ]),
  );
  const entrega = criarEntrega({
    admin,
    push,
    email,
    origem,
    inscricoes: inscricoesRes.data ?? [],
    querEmail: (id) => querEmail.has(id),
    jaEnviadas: new Set(
      (enviadasRes.data ?? []).map((e) => `${e.pessoa_id}|${e.tipo}|${e.referencia}|${e.canal}`),
    ),
    contagem: resultado,
  });

  for (const p of pessoasRes.data ?? []) {
    try {
      await avisarPessoa(p);
    } catch (e) {
      console.error("[notificações] Erro no lembrete da função de uma pessoa:", e);
      resultado.falhas++;
    }
  }

  entrega.fechar();
  return resultado;

  async function avisarPessoa(p: Pessoa) {
    // Só as funções de servo da congregação atual da pessoa.
    const designacoes = (servosDe.get(p.id) ?? []).filter((s) => s.congregacao_id === p.congregacao_id);
    const servos = designacoes.map((s) => s.funcao);

    for (const def of LEMBRETES) {
      const papel = papelLembrete(def.tipo, p.funcoes, servos);
      if (!papel) continue;
      const linha = lembretes.get(`${p.id}|${def.tipo}`);
      let config: ConfigLembrete = linha ?? configPadrao(def.tipo, servos);
      if (papel === "simples") config = { ...config, extras: [], insistir: false };
      if (!config.ativo) continue;
      // Sem escolhas gravadas, vale desde a designação do servo responsável.
      const inicio = linha?.ativado_em ?? designacoes.find((s) => s.funcao === def.responsavel)?.designado_em;

      const ciclo = cicloAtual(def.tipo, config, agora);
      const estado = estadoDe(ciclos.get(`${p.id}|${def.tipo}|${ciclo.referencia}`));
      if (!deveAvisar(config, ciclo, estado, agora, inicio ? relogio(new Date(inicio)) : null)) continue;

      const chave = config.insistir
        ? criarChaveResposta({ pessoaId: p.id, tipo: def.tipo, referencia: ciclo.referencia })
        : null;
      const aviso: Aviso = {
        ...textoLembrete(ciclo, Boolean(estado?.ultimoEnvio)),
        caminho: caminhoDoLembrete(def.tipo, servos, areasDe.get(p.id) ?? [], p.funcoes.includes("secretario")),
        marca: `baruk-${def.tipo}`,
        respostas: chave ? { feito: def.feitoCurto, adiar: "Me lembre de novo", chave } : undefined,
      };
      if (!(await entrega.avisar(p, def.tipo, `${ciclo.referencia}@${hora}`, aviso))) continue;

      const { error } = await admin
        .from("lembretes_ciclos")
        .upsert(
          { pessoa_id: p.id, tipo: def.tipo, referencia: ciclo.referencia, ultimo_envio: instante.toISOString() },
          { onConflict: "pessoa_id,tipo,referencia" },
        );
      if (error) console.error("[notificações] Erro ao registrar o ciclo do lembrete:", error.message);
    }
  }
}
