"use client";

import { usePathname } from "next/navigation";
import { BookUser, CalendarCheck, ClipboardList, Network, UserRound } from "lucide-react";
import type { ServoComArea } from "@/lib/notificacoes/funcoes";
import { AbasArea, type Aba } from "../_visao/abas-area";
import { abasDasAreas } from "../_servos/icones";

const PRINCIPAIS: Aba[] = [
  { href: "/secretario", rotulo: "Relatórios", icone: ClipboardList, exato: true },
  { href: "/secretario/reunioes", rotulo: "Reuniões", icone: CalendarCheck },
  { href: "/secretario/registros", rotulo: "Registros", icone: BookUser },
];

/** No celular, ficam no menu "Mais" (⋮) da barra inferior. */
const SECUNDARIAS: Aba[] = [
  { href: "/secretario/pessoas", rotulo: "Pessoas", icone: UserRound },
  { href: "/secretario/grupos", rotulo: "Grupos", icone: Network },
];

/**
 * Todas as abas, na ordem (subitens da barra lateral no desktop). Com as
 * áreas próprias dos servos (Contas, Publicações) que o secretário ativou.
 */
export function abasDoSecretario(areas: ServoComArea[] = []): Aba[] {
  return [...PRINCIPAIS, ...SECUNDARIAS, ...abasDasAreas(areas)];
}

/** Abas da área do secretário, com a aba atual destacada. */
export function AbasSecretario({ areas }: { areas: ServoComArea[] }) {
  return <Abas pathname={usePathname()} areas={areas} />;
}

/**
 * Abas sem destaque: usadas enquanto o endereço ainda não está disponível
 * (pré-renderização), dentro do fallback do <Suspense>.
 */
export function AbasSecretarioEstaticas() {
  return <Abas pathname={null} />;
}

function Abas({ pathname, areas = [] }: { pathname: string | null; areas?: ServoComArea[] }) {
  return (
    <AbasArea
      rotulo="Área do secretário"
      principais={PRINCIPAIS}
      secundarias={[...SECUNDARIAS, ...abasDasAreas(areas)]}
      pathname={pathname}
    />
  );
}
