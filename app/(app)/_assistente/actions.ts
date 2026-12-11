"use server";

import { comandosPermitidos, destinosPermitidos, type Papel } from "@/lib/comandos/catalogo";
import { resolverComando } from "@/lib/comandos/resolver";
import type { RespostaAssistente } from "@/lib/comandos/tipos";
import { assistenteDisponivel, ErroComando, interpretarComandoFalado } from "@/lib/ia/comandos";
import { anoDeServico, dataAtual, diaDaSemana, mesesAbertos, rotuloMes } from "@/lib/mes";
import { canaisNotificacao } from "@/lib/notificacoes/config";
import { getAcessos, getGruposSupervisionados, veTodosRegistros } from "@/lib/permissoes";
import { getPessoa } from "@/lib/pessoa";
import { servicoIntegral } from "@/lib/types";
import { infoModelo } from "../secretario/reunioes/modelo";

// Assistente de voz: interpreta o pedido falado e devolve o que fazer. Não
// grava nada: gravações acontecem na tela aberta (com RLS) ou no diário do
// aparelho, sempre depois da confirmação da pessoa.

const MAX_CARACTERES = 600;

export async function interpretarPedido(
  texto: string,
  anterior?: { fala: string; pergunta: string },
): Promise<RespostaAssistente> {
  if (!assistenteDisponivel())
    return {
      tipo: "erro",
      mensagem: "O assistente de voz não está configurado.",
    };
  const fala = typeof texto === "string" ? texto.trim() : "";
  if (!fala)
    return {
      tipo: "erro",
      mensagem: "Não ouvi nada. Toque no microfone e fale de novo.",
    };
  if (fala.length > MAX_CARACTERES)
    return {
      tipo: "erro",
      mensagem: "O pedido ficou longo demais. Tente resumir.",
    };
  const conversa =
    anterior && typeof anterior.fala === "string" && typeof anterior.pergunta === "string"
      ? {
          fala: anterior.fala.slice(0, MAX_CARACTERES),
          pergunta: anterior.pergunta.slice(0, 300),
        }
      : undefined;

  const { supabase, pessoa } = await getPessoa();
  if (!pessoa) return { tipo: "erro", mensagem: "Seu cadastro não está ativo." };
  const [acessos, grupos] = await Promise.all([getAcessos(), getGruposSupervisionados()]);

  const papeis = new Set<Papel>(["publicador"]);
  if (acessos.secretario) papeis.add("secretario");
  if (veTodosRegistros(pessoa)) papeis.add("comissao");
  if (acessos.superintendente) papeis.add("superintendente");
  const canais = canaisNotificacao();
  const ctx = { papeis, notificacoes: canais.push || canais.email };

  const hoje = dataAtual();
  const [mesAnterior, mesAtual] = mesesAbertos();
  try {
    const interpretacao = await interpretarComandoFalado(fala, {
      comandos: comandosPermitidos(ctx),
      destinos: destinosPermitidos(ctx),
      hoje,
      diaDaSemana: diaDaSemana(hoje),
      mesAnterior: rotuloMes(mesAnterior),
      mesAtual: rotuloMes(mesAtual),
      anoServicoAtual: anoDeServico(mesAtual),
      anterior: conversa,
    });
    // A IA só recebeu os comandos permitidos, mas confere de novo.
    if (interpretacao.comando !== "nenhum" && !comandosPermitidos(ctx).some((c) => c.id === interpretacao.comando)) {
      return { tipo: "erro", mensagem: "Você não tem acesso a esse recurso." };
    }
    return await resolverComando(interpretacao, {
      ...ctx,
      supabase,
      pessoaId: pessoa.id,
      congregacaoId: pessoa.congregacao_id,
      servicoIntegral: servicoIntegral(pessoa),
      grupos: grupos.map((g) => g.id),
      temModeloS88: async () => (await infoModelo(supabase, pessoa.congregacao_id)) !== null,
    });
  } catch (e) {
    if (e instanceof ErroComando) return { tipo: "erro", mensagem: e.message };
    console.error("Erro no assistente de voz:", e);
    return {
      tipo: "erro",
      mensagem: "Não foi possível atender o pedido agora.",
    };
  }
}
