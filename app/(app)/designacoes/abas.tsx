"use client";

import { usePathname } from "next/navigation";
import { BookOpen, Brush, CalendarDays, Dices, Mic2, Users } from "lucide-react";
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

/**
 * A aba Sorteio está escondida por ora (a página e o código continuam em
 * /designacoes/sorteio). Mude para true para mostrá-la de novo a quem monta as
 * designações.
 */
const MOSTRAR_SORTEIO = false;

/** Só para quem monta as designações. */
const SORTEIO: Aba = { href: "/designacoes/sorteio", rotulo: "Sorteio", icone: Dices };

/** Todas as abas, na ordem (subitens da barra lateral no desktop). */
export function abasDesignacoes(sorteio: boolean): Aba[] {
  return [...PRINCIPAIS, ...SECUNDARIAS, ...(sorteio && MOSTRAR_SORTEIO ? [SORTEIO] : [])];
}

export function AbasDesignacoes({ sorteio }: { sorteio: boolean }) {
  return (
    <AbasArea
      rotulo="Designações"
      principais={PRINCIPAIS}
      secundarias={[...SECUNDARIAS, ...(sorteio && MOSTRAR_SORTEIO ? [SORTEIO] : [])]}
      pathname={usePathname()}
    />
  );
}

/** Sem destaque, para o fallback do <Suspense> (pré-renderização). */
export function AbasDesignacoesEstaticas() {
  return <AbasArea rotulo="Designações" principais={PRINCIPAIS} secundarias={SECUNDARIAS} pathname={null} />;
}
