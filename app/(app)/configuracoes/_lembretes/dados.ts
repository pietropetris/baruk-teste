import "server-only";
import { getServosEAreas } from "@/lib/notificacoes/areas";
import { canaisNotificacao } from "@/lib/notificacoes/config";
import {
  LEMBRETES,
  cicloAtual,
  configPadrao,
  papelLembrete,
  relogio,
  rotuloCiclo,
  servoComArea,
  type ConfigLembrete,
  type ServoComArea,
} from "@/lib/notificacoes/funcoes";
import { COLUNAS_CICLO, COLUNAS_LEMBRETE, estadoDe, type LinhaLembrete } from "@/lib/notificacoes/lembretes-funcoes";
import { getPessoa } from "@/lib/pessoa";
import type { ItemLembrete } from "./gerenciar";

/**
 * Lembretes das funções da pessoa logada, com o estado do ciclo atual. Comum
 * ao card de Configurações e às áreas próprias (Contas, Publicações). null =
 * nenhum canal de notificação configurado, sem cadastro ou sem lembretes.
 */
export async function carregarLembretes(): Promise<{ itens: ItemLembrete[]; areas: ServoComArea[] } | null> {
  const canais = canaisNotificacao();
  if (!canais.push && !canais.email) return null;

  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return null;

  const { servos, areas } = await getServosEAreas();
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
  const itens = disponiveis.map(({ def, papel }): ItemLembrete => {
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
      // Lembrete do próprio servo (pode ir para a área dele); os outros ficam em Configurações.
      grupo: servoComArea(def.responsavel) && servos.includes(def.responsavel) ? def.responsavel : null,
      config,
      ciclo: { referencia: ciclo.referencia, rotulo: rotuloCiclo(ciclo) },
      pendente: Boolean(estado?.ultimoEnvio && !estado.concluidoEm),
      concluidoEm: estado?.concluidoEm ?? null,
    };
  });
  return { itens, areas };
}
