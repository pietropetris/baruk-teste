"use client";

import { usePathname } from "next/navigation";
import { BellOff, CalendarClock, CalendarRange, ClipboardPen, History, Landmark, Wrench } from "lucide-react";
import { AbasArea, type Aba } from "../_visao/abas-area";

const RELATORIO: Aba = { href: "/lembretes", rotulo: "Relatório", icone: ClipboardPen, exato: true };
const FUNCOES: Aba = { href: "/lembretes/funcoes", rotulo: "Funções", icone: Landmark };
const EVENTOS: Aba = { href: "/lembretes/eventos", rotulo: "Eventos", icone: CalendarClock };
const DESIGNACOES: Aba = { href: "/lembretes/designacoes", rotulo: "Designações", icone: CalendarRange };
const MANUTENCAO: Aba = { href: "/lembretes/manutencao", rotulo: "Manutenção", icone: Wrench };
const SILENCIO: Aba = { href: "/lembretes/silencio", rotulo: "Silêncio", icone: BellOff };
const HISTORICO: Aba = { href: "/lembretes/historico", rotulo: "Histórico", icone: History };

/** Funções só existe para quem tem lembretes de função; Manutenção, para o Contato de Manutenção. */
function grupos(funcoes: boolean, manutencao: boolean) {
  return {
    principais: [
      RELATORIO,
      ...(funcoes ? [FUNCOES] : []),
      ...(manutencao ? [MANUTENCAO] : []),
      EVENTOS,
      DESIGNACOES,
    ],
    // No celular, ficam no menu "Mais" (⋮) da barra inferior.
    secundarias: [SILENCIO, HISTORICO],
  };
}

/** Todas as abas, na ordem (subitens da barra lateral no computador). */
export function abasLembretes(funcoes: boolean, manutencao: boolean): Aba[] {
  const g = grupos(funcoes, manutencao);
  return [...g.principais, ...g.secundarias];
}

export function AbasLembretes({ funcoes, manutencao }: { funcoes: boolean; manutencao: boolean }) {
  return <AbasArea rotulo="Lembretes" {...grupos(funcoes, manutencao)} pathname={usePathname()} />;
}

/** Sem destaque, para o fallback do <Suspense> (pré-renderização). */
export function AbasLembretesEstaticas() {
  return <AbasArea rotulo="Lembretes" {...grupos(true, false)} pathname={null} />;
}
