"use client";

import { usePathname } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { AbasArea, type Aba } from "../_visao/abas-area";

export const ABAS_ADMINISTRACAO: Aba[] = [
  {
    href: "/administracao",
    rotulo: "Funções",
    icone: ShieldCheck,
    exato: true,
  },
  { href: "/administracao/acessos", rotulo: "Acessos", icone: KeyRound },
];

/** Abas da Administração (coordenador). */
export function AbasAdministracao() {
  return <AbasArea rotulo="Administração" principais={ABAS_ADMINISTRACAO} pathname={usePathname()} />;
}

/** Sem destaque, para o fallback do <Suspense> (pré-renderização). */
export function AbasAdministracaoEstaticas() {
  return <AbasArea rotulo="Administração" principais={ABAS_ADMINISTRACAO} pathname={null} />;
}
