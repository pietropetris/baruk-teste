import { canaisNotificacao } from "@/lib/notificacoes/config";
import {
  LEMBRETES,
  cicloAtual,
  configPadrao,
  papelLembrete,
  relogio,
  rotuloCiclo,
  type ConfigLembrete,
} from "@/lib/notificacoes/funcoes";
import { COLUNAS_CICLO, COLUNAS_LEMBRETE, estadoDe, type LinhaLembrete } from "@/lib/notificacoes/lembretes-funcoes";
import { getPessoa } from "@/lib/pessoa";
import type { FuncaoServo } from "@/lib/types";
import { GerenciarLembretes, type ItemLembrete } from "./gerenciar";

/**
 * Card "Lembretes da função" de Configurações, separado do card
 * Notificações (que diz onde receber). Só aparece com algum canal configurado
 * e para quem tem um desses lembretes: servo de contas, administrador da
 * conta bancária, secretário, coordenador e servo de publicações.
 */
export async function SecaoLembretes() {
  const canais = canaisNotificacao();
  if (!canais.push && !canais.email) return null;

  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return null;

  const { data: designacoes } = await supabase
    .from("servos_designados")
    .select("funcao")
    .eq("pessoa_id", pessoa.id)
    .eq("congregacao_id", pessoa.congregacao_id);
  const servos = (designacoes ?? []).map((s) => s.funcao as FuncaoServo);
  const disponiveis = LEMBRETES.flatMap((def) => {
    const papel = papelLembrete(def.tipo, pessoa.funcoes, servos);
    return papel ? [{ def, papel }] : [];
  });
  if (disponiveis.length === 0) return null;

  const [lembretesRes, ciclosRes] = await Promise.all([
    supabase
      .from("lembretes_funcao")
      .select(COLUNAS_LEMBRETE)
      .eq("pessoa_id", pessoa.id)
      .overrideTypes<LinhaLembrete[], { merge: false }>(),
    supabase
      .from("lembretes_ciclos")
      .select(COLUNAS_CICLO)
      .eq("pessoa_id", pessoa.id)
      .order("referencia", { ascending: false })
      .limit(20),
  ]);
  if (lembretesRes.error) console.error("Erro ao carregar lembretes:", lembretesRes.error);

  const agora = relogio();
  const itens: ItemLembrete[] = disponiveis.map(({ def, papel }) => {
    const linha = (lembretesRes.data ?? []).find((l) => l.tipo === def.tipo);
    const config: ConfigLembrete = linha
      ? {
          ativo: linha.ativo,
          dia: linha.dia,
          hora: linha.hora,
          extras: linha.extras,
          insistir: linha.insistir,
          insistencia: linha.insistencia,
        }
      : configPadrao(def.tipo, servos);
    const ciclo = cicloAtual(def.tipo, config, agora);
    const estado = estadoDe((ciclosRes.data ?? []).find((c) => c.tipo === def.tipo && c.referencia === ciclo.referencia));
    return {
      tipo: def.tipo,
      papel,
      config,
      ciclo: { referencia: ciclo.referencia, rotulo: rotuloCiclo(ciclo) },
      pendente: Boolean(estado?.ultimoEnvio && !estado.concluidoEm),
      concluidoEm: estado?.concluidoEm ?? null,
    };
  });

  return <GerenciarLembretes itens={itens} />;
}
