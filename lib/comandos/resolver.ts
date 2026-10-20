import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { REUNIOES, reuniaoDoDia, semanaDaData } from "@/lib/assistencia";
import { formatarDuracao, MAXIMO_MINUTOS } from "@/lib/diario";
import {
  anoDeServico,
  dataAtual,
  dataValida,
  formatarDia,
  mesesAbertos,
  rotuloAnoDeServico,
  rotuloMes,
} from "@/lib/mes";
import type { ServicoIntegral } from "@/lib/types";
import { destinosPermitidos, type ContextoComandos, type Interpretacao } from "./catalogo";
import { procurarPessoas, type PessoaBusca } from "./pessoas";
import type { Opcao, RespostaAssistente } from "./tipos";

// Transforma a interpretação da IA numa resposta concreta: resolve nomes
// (a lista da congregação não vai à IA), datas, mês e semana, e confere de
// novo as permissões. Quem grava continua sendo a tela (com RLS) ou o
// navegador (diário), sempre depois da confirmação.

export type ContextoResolucao = ContextoComandos & {
  supabase: SupabaseClient;
  pessoaId: string;
  congregacaoId: number;
  servicoIntegral: ServicoIntegral | null;
  /** Grupos que a pessoa supervisiona (busca de nomes do SG). */
  grupos: number[];
  /** Modelo do S-88 já enviado. */
  temModeloS88: () => Promise<boolean>;
};

const nomeMes = (mes: string) => rotuloMes(mes).split(" ")[0];

export async function resolverComando(r: Interpretacao, ctx: ContextoResolucao): Promise<RespostaAssistente> {
  const hoje = dataAtual();
  const anoAtual = anoDeServico(hoje.slice(0, 7));

  switch (r.comando) {
    case "nenhum":
      return r.pergunta ? { tipo: "pergunta", texto: r.pergunta } : { tipo: "erro", mensagem: "Não entendi o pedido." };

    case "ir_para": {
      const destino = destinosPermitidos(ctx).find((d) => d.id === r.destino);
      if (!destino) return { tipo: "erro", mensagem: "Não encontrei essa tela." };
      return { tipo: "executar", mensagem: `Abrindo ${destino.rotulo}…`, execucao: { tipo: "navegar", href: destino.href(ctx) } };
    }

    case "registrar_horas": {
      if (!r.horas || r.horas <= 0) return { tipo: "pergunta", texto: "Quantas horas quer registrar?" };
      const minutos = Math.round(r.horas * 60);
      if (minutos > MAXIMO_MINUTOS) return { tipo: "erro", mensagem: "Um lançamento não pode passar de 24 horas." };
      const data = r.data ?? hoje;
      if (!dataValida(data)) return { tipo: "pergunta", texto: "Em que dia foram essas horas?" };
      if (data > hoje) return { tipo: "erro", mensagem: "Não dá para registrar horas num dia que ainda não chegou." };
      const pr = ctx.servicoIntegral === "pioneiro_regular";
      const ldc = Boolean(r.ldc) && pr;
      const nota = (r.nota ?? "").trim().slice(0, 200);
      const detalhes = [
        ...(ldc ? ["Horas de LDC"] : []),
        ...(r.ldc && !pr ? ["LDC é só de pioneiros regulares: lançado como horas de campo."] : []),
        ...(nota ? [`Nota: ${nota}`] : []),
      ];
      return {
        tipo: "confirmar",
        titulo: `Registrar ${formatarDuracao(minutos)} em ${data === hoje ? "hoje" : formatarDia(data)}?`,
        detalhes,
        botao: "Registrar",
        execucao: {
          tipo: "diario",
          pessoaId: ctx.pessoaId,
          exigeAuxiliar: ctx.servicoIntegral === null,
          lancamento: { data, minutos, ldc, nota },
        },
      };
    }

    case "fazer_relatorio": {
      const [anterior, atual] = mesesAbertos();
      if (r.mes === "outro") {
        return {
          tipo: "erro",
          mensagem: `Só dá para enviar o relatório de ${nomeMes(anterior)} ou de ${nomeMes(atual)}.`,
        };
      }
      const mes = r.mes === "atual" ? atual : anterior;
      return {
        tipo: "executar",
        mensagem: `Abrindo o relatório de ${nomeMes(mes)}…`,
        execucao: { tipo: "relatorio", href: `/publicador?mes=${mes}`, mes },
      };
    }

    case "lancar_assistencia": {
      if (r.assistencia === null || r.assistencia === undefined) {
        return { tipo: "pergunta", texto: "Quantas pessoas assistiram?" };
      }
      if (r.assistencia < 0 || r.assistencia > 9999) return { tipo: "erro", mensagem: "Número de assistência inválido." };
      if (!r.data || !dataValida(r.data)) return { tipo: "pergunta", texto: "De que dia foi a reunião?" };
      if (r.data > hoje) return { tipo: "erro", mensagem: "Essa reunião ainda não aconteceu." };
      const { mes, semana } = semanaDaData(r.data);
      const reuniao = r.reuniao && r.reuniao !== "nao_mencionado" ? r.reuniao : reuniaoDoDia(r.data);
      const rotulo = REUNIOES.find((x) => x.valor === reuniao)!.rotulo.toLowerCase();
      return {
        tipo: "executar",
        mensagem: `Abrindo Reuniões: ${rotulo}, semana ${semana} de ${nomeMes(mes)}, com ${r.assistencia}. Confira e toque em Salvar mês.`,
        execucao: {
          tipo: "assistencia",
          href: `/secretario/reunioes?mes=${mes}`,
          dados: { mes, reuniao, semana, assistencia: r.assistencia },
        },
      };
    }

    case "exportar_s21": {
      const ano = r.ano_servico ?? anoAtual;
      if (ano > anoAtual || ano < 1990) return { tipo: "erro", mensagem: "Ano de serviço inválido." };
      const periodo = `Ano de serviço ${rotuloAnoDeServico(ano)}`;
      const href = (pessoas: string) => `/secretario/registros/exportar?formato=pdf&pessoas=${pessoas}&de=${ano}&ate=${ano}`;
      if (r.todas) {
        return {
          tipo: "confirmar",
          titulo: "Baixar o S-21 de todos?",
          detalhes: [periodo, "Pessoas com cadastro ativo, uma página por pessoa (PDF)."],
          botao: "Baixar",
          execucao: { tipo: "baixar", href: href("todas") },
        };
      }
      if (!r.pessoa) return { tipo: "pergunta", texto: "O S-21 de quem? Diga o nome ou “de todos”." };
      return comPessoa(r.pessoa, ctx, (p) => ({
        tipo: "confirmar",
        titulo: `Baixar o S-21 de ${p.nome}?`,
        detalhes: [periodo, "PDF"],
        botao: "Baixar",
        execucao: { tipo: "baixar", href: href(p.id) },
      }));
    }

    case "exportar_s88": {
      const ano = r.ano_servico ?? anoAtual;
      if (ano > anoAtual || ano < 2000) return { tipo: "erro", mensagem: "Ano de serviço inválido." };
      if (!(await ctx.temModeloS88())) {
        return {
          tipo: "erro",
          mensagem: "Antes de exportar, envie o modelo do S-88 (PDF) na aba Reuniões.",
          link: { href: "/secretario/reunioes", rotulo: "Abrir Reuniões" },
        };
      }
      return {
        tipo: "confirmar",
        titulo: "Baixar o S-88?",
        detalhes: [`Ano de serviço ${rotuloAnoDeServico(ano)}`, "PDF"],
        botao: "Baixar",
        execucao: { tipo: "baixar", href: `/secretario/reunioes/exportar?ano=${ano}` },
      };
    }

    case "abrir_pessoa": {
      if (!r.pessoa) return { tipo: "pergunta", texto: "De quem?" };
      const secretario = ctx.papeis.has("secretario");
      const registro = !secretario || r.parte === "registro";
      return comPessoa(r.pessoa, ctx, (p) => ({
        tipo: "executar",
        mensagem: `Abrindo ${registro ? "o registro" : "a ficha"} de ${p.nome}…`,
        execucao: {
          tipo: "navegar",
          href: secretario
            ? `/secretario/${registro ? "registros" : "pessoas"}/${p.id}`
            : `/registros/${p.id}`,
        },
      }));
    }
  }
}

/** Procura a pessoa falada; uma só → `acao`; várias → "Qual delas?". */
async function comPessoa(
  falado: string,
  ctx: ContextoResolucao,
  acao: (p: PessoaBusca) => RespostaAssistente,
): Promise<RespostaAssistente> {
  let consulta = ctx.supabase
    .from("pessoas")
    .select("id, nome, ativo, grupo_id")
    .eq("congregacao_id", ctx.congregacaoId);
  // O SG (sem ser da comissão) só procura no próprio grupo.
  if (!ctx.papeis.has("secretario") && !ctx.papeis.has("comissao")) {
    if (ctx.grupos.length === 0) return { tipo: "erro", mensagem: "Você não tem acesso a registros de outras pessoas." };
    consulta = consulta.in("grupo_id", ctx.grupos);
  }
  const { data, error } = await consulta.overrideTypes<PessoaBusca[], { merge: false }>();
  if (error) {
    console.error("Assistente: erro ao procurar pessoas:", error.message);
    return { tipo: "erro", mensagem: "Não foi possível procurar a pessoa agora." };
  }

  const achadas = procurarPessoas(falado, data ?? []);
  if (achadas.length === 0) return { tipo: "erro", mensagem: `Não encontrei ninguém chamado “${falado}”.` };
  if (achadas.length === 1) return acao(achadas[0]);
  if (achadas.length > 6) {
    return { tipo: "erro", mensagem: `Encontrei ${achadas.length} pessoas para “${falado}”. Diga o nome completo.` };
  }
  return {
    tipo: "escolher",
    pergunta: "Qual delas?",
    opcoes: achadas.map(
      (p): Opcao => ({ rotulo: p.nome, detalhe: p.ativo ? undefined : "Cadastro desativado", resposta: acao(p) }),
    ),
  };
}
