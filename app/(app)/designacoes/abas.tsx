"use client";

import { usePathname } from "next/navigation";
import { BookOpen, Brush, CalendarDays, Mic2, Users } from "lucide-react";
import { AbasArea, type Aba } from "../_visao/abas-area";

const PRINCIPAIS: Aba[] = [
  { href: "/designacoes", rotulo: "Meio de semana", icone: BookOpen, exato: true },
  { href: "/designacoes/fim-de-semana", rotulo: "Fim de semana", icone: CalendarDays },
  { href: "/designacoes/campo", rotulo: "Campo", icone: Users },
];

/** No celular, ficam no menu "Mais" (⋮) da barra inferior. */
const SECUNDARIAS: Aba[] = [
  { href: "/designacoes/limpeza", rotulo: "Limpeza", icone: Brush },
  { href: "/designacoes/indicadores", rotulo: "Indicadores e som", icone: Mic2 },
];

/** Todas as abas, na ordem (subitens da barra lateral no desktop). */
export const ABAS_DESIGNACOES: Aba[] = [...PRINCIPAIS, ...SECUNDARIAS];

export function AbasDesignacoes() {
  return <AbasArea rotulo="Designações" principais={PRINCIPAIS} secundarias={SECUNDARIAS} pathname={usePathname()} />;
}

/** Sem destaque, para o fallback do <Suspense> (pré-renderização). */
export function AbasDesignacoesEstaticas() {
  return <AbasArea rotulo="Designações" principais={PRINCIPAIS} secundarias={SECUNDARIAS} pathname={null} />;
}
