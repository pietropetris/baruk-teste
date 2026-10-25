import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { segredoNotificacoes } from "./config";
import { tipoLembreteValido, type TipoLembrete } from "./funcoes";

// Chave dos botões "Já fiz" / "Me lembre de novo" das notificações dos
// lembretes das funções. O service worker a devolve em
// /api/notificacoes/responder, sem depender da sessão do navegador (que pode
// ter vencido). Assinada com NOTIFICACOES_SEGREDO; vale só para aquela
// pessoa, aquele lembrete e aquele ciclo, por VALIDADE_DIAS (cada aviso leva
// uma chave nova).

export type DadosResposta = { pessoaId: string; tipo: TipoLembrete; referencia: string };

const VALIDADE_DIAS = 10;

const assinar = (segredo: string, conteudo: string) =>
  createHmac("sha256", segredo).update(conteudo).digest("base64url");

export function criarChaveResposta(dados: DadosResposta): string | null {
  const segredo = segredoNotificacoes();
  if (!segredo) return null;
  const expira = Math.floor(Date.now() / 1000) + VALIDADE_DIAS * 86_400;
  const conteudo = `${dados.pessoaId}.${dados.tipo}.${dados.referencia}.${expira}`;
  return `${conteudo}.${assinar(segredo, conteudo)}`;
}

export function lerChaveResposta(chave: unknown): DadosResposta | null {
  const segredo = segredoNotificacoes();
  if (!segredo || typeof chave !== "string" || chave.length > 200) return null;
  const partes = chave.split(".");
  if (partes.length !== 5) return null;
  const [pessoaId, tipo, referencia, expira, assinatura] = partes;
  const esperada = Buffer.from(assinar(segredo, `${pessoaId}.${tipo}.${referencia}.${expira}`));
  const recebida = Buffer.from(assinatura);
  if (esperada.length !== recebida.length || !timingSafeEqual(esperada, recebida)) return null;
  if (!(Number(expira) > Date.now() / 1000)) return null;
  if (!tipoLembreteValido(tipo) || !/^\d{4}-\d{2}(-\d{2})?$/.test(referencia)) return null;
  return { pessoaId, tipo, referencia };
}
