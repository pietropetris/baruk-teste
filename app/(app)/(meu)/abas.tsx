"use client";

import { usePathname } from "next/navigation";
import { ClipboardPen, Clock } from "lucide-react";
import { AbasArea, type Aba } from "../_visao/abas-area";

/** "Meu Relatório" no cabeçalho abre em Registrar horas. */
export const ABAS_MEU_RELATORIO: Aba[] = [
  { href: "/horas", rotulo: "Registrar horas", icone: Clock },
  { href: "/publicador", rotulo: "Meu relatório", icone: ClipboardPen },
];

export function AbasMeuRelatorio() {
  return <AbasArea rotulo="Meu relatório" principais={ABAS_MEU_RELATORIO} pathname={usePathname()} />;
}

/** Sem destaque, para o fallback do <Suspense> (pré-renderização). */
export function AbasMeuRelatorioEstaticas() {
  return <AbasArea rotulo="Meu relatório" principais={ABAS_MEU_RELATORIO} pathname={null} />;
}
