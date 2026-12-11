"use client";

import { usePathname } from "next/navigation";
import { CalendarDays, MapPin, Repeat, ShoppingCart } from "lucide-react";
import { AbasArea, type Aba } from "../_visao/abas-area";

export const ABAS_TP: Aba[] = [
  {
    href: "/testemunho-publico",
    rotulo: "Horários",
    icone: CalendarDays,
    exato: true,
  },
  {
    href: "/testemunho-publico/fixos",
    rotulo: "Horários fixos",
    icone: Repeat,
  },
  {
    href: "/testemunho-publico/equipamentos",
    rotulo: "Equipamentos",
    icone: ShoppingCart,
  },
  { href: "/testemunho-publico/pontos", rotulo: "Pontos", icone: MapPin },
];

export function AbasTP() {
  return <AbasArea rotulo="Testemunho público" principais={ABAS_TP} pathname={usePathname()} />;
}
