"use client";

import { usePathname } from "next/navigation";
import { BookUser, CalendarCheck, ClipboardList, Network, ShieldCheck, UserRound } from "lucide-react";
import { AbasArea, type Aba } from "../_visao/abas-area";

const PRINCIPAIS: Aba[] = [
  {
    href: "/secretario",
    rotulo: "Relatórios",
    icone: ClipboardList,
    exato: true,
  },
  { href: "/secretario/reunioes", rotulo: "Reuniões", icone: CalendarCheck },
  { href: "/secretario/registros", rotulo: "Registros", icone: BookUser },
];

/** No celular, ficam no menu "Mais" (⋮) da barra inferior. */
const SECUNDARIAS: Aba[] = [
  { href: "/secretario/pessoas", rotulo: "Pessoas", icone: UserRound },
  { href: "/secretario/grupos", rotulo: "Grupos", icone: Network },
  { href: "/secretario/funcoes", rotulo: "Funções", icone: ShieldCheck },
];

/** Todas as abas, na ordem (subitens da barra lateral no desktop). */
export function abasDoSecretario(): Aba[] {
  return [...PRINCIPAIS, ...SECUNDARIAS];
}

/** Abas da área do secretário, com a aba atual destacada. */
export function AbasSecretario() {
  return <Abas pathname={usePathname()} />;
}

/**
 * Abas sem destaque: usadas enquanto o endereço ainda não está disponível
 * (pré-renderização), dentro do fallback do <Suspense>.
 */
export function AbasSecretarioEstaticas() {
  return <Abas pathname={null} />;
}

function Abas({ pathname }: { pathname: string | null }) {
  return <AbasArea rotulo="Área do secretário" principais={PRINCIPAIS} secundarias={SECUNDARIAS} pathname={pathname} />;
}
