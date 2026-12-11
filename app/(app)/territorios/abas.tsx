"use client";

import { usePathname } from "next/navigation";
import { ChartColumn, Map as IconeMapa, MapPinCheck, Pencil } from "lucide-react";
import { AbasArea, type Aba } from "../_visao/abas-area";

/** Quais abas da área Territórios o login vê (calculado no servidor). */
export type AcessoTerritorios = {
  /** Usar em campo: registrar o trabalho da saída (dirigente, capitão, quem edita). */
  campo: boolean;
  /** Análise de territórios: comissão, servo de territórios e SGs. */
  analise: boolean;
  /** Editar os territórios (comissão e servo de territórios); sem isso, a aba é só o mapa. */
  editar: boolean;
  /** Vê o mapa dos territórios (editores, dirigentes de campo e SGs). */
  mapa: boolean;
};

/** Abas na ordem: Usar em campo, Análise de territórios e Editar territórios (ou Mapa, para quem só vê). */
export function abasTerritorios(a: AcessoTerritorios): Aba[] {
  const abas: Aba[] = [];
  if (a.campo)
    abas.push({
      href: "/campo-territorio",
      rotulo: "Usar em campo",
      icone: MapPinCheck,
    });
  if (a.analise)
    abas.push({
      href: "/territorios/analise",
      rotulo: "Análise de territórios",
      icone: ChartColumn,
    });
  if (a.mapa) {
    abas.push(
      a.editar
        ? {
            href: "/territorios",
            rotulo: "Editar territórios",
            icone: Pencil,
            exato: true,
          }
        : {
            href: "/territorios",
            rotulo: "Mapa dos territórios",
            icone: IconeMapa,
            exato: true,
          },
    );
  }
  return abas;
}

export function AbasTerritorios({ acesso }: { acesso: AcessoTerritorios }) {
  const abas = abasTerritorios(acesso);
  return <AbasArea rotulo="Territórios" principais={abas} pathname={usePathname()} />;
}
