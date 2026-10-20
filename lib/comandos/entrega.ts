// Entrega do assistente de voz para a tela que ele abre (só no navegador):
// o que foi falado fica no sessionStorage, nunca no endereço, e a tela
// consome uma vez ao abrir. Nada é salvo: a pessoa confere e salva na tela.

import type { Reuniao } from "@/lib/assistencia";

const CHAVE_RELATORIO = "baruk:voz:relatorio";
const CHAVE_ASSISTENCIA = "baruk:voz:assistencia";
/** Entrega mais antiga que isso é ignorada (ex.: a tela não chegou a abrir). */
const VALIDADE_MS = 2 * 60_000;

export type AssistenciaFalada = { mes: string; reuniao: Reuniao; semana: number; assistencia: number };

/**
 * Avisa a tela já aberta (o assistente pode ser usado na própria tela de
 * destino, que então não remonta).
 */
export const EVENTO_ENTREGA = "baruk:voz-entrega";

function guardar(chave: string, valor: object) {
  try {
    sessionStorage.setItem(chave, JSON.stringify({ ...valor, em: Date.now() }));
    window.dispatchEvent(new Event(EVENTO_ENTREGA));
  } catch {
    // Sem armazenamento: a tela abre sem preencher.
  }
}

function tomar<T extends { mes: string }>(chave: string, mes: string): T | null {
  try {
    const bruto = sessionStorage.getItem(chave);
    if (!bruto) return null;
    const v = JSON.parse(bruto) as T & { em: number };
    if (v.mes !== mes) return null;
    sessionStorage.removeItem(chave);
    return Date.now() - v.em <= VALIDADE_MS ? v : null;
  } catch {
    return null;
  }
}

/** Meu relatório: a fala inteira, interpretada lá pelo microfone do relatório. */
export function entregarRelatorioFalado(mes: string, fala: string) {
  guardar(CHAVE_RELATORIO, { mes, fala });
}

export function tomarRelatorioFalado(mes: string): string | null {
  return tomar<{ mes: string; fala: string }>(CHAVE_RELATORIO, mes)?.fala ?? null;
}

/** Reuniões: a semana a preencher. */
export function entregarAssistencia(a: AssistenciaFalada) {
  guardar(CHAVE_ASSISTENCIA, a);
}

export function tomarAssistencia(mes: string): AssistenciaFalada | null {
  return tomar<AssistenciaFalada>(CHAVE_ASSISTENCIA, mes);
}
