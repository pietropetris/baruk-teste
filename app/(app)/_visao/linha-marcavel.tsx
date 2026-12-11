"use client";

import { createElement, useState } from "react";

/**
 * Linha de uma lista com destaque: com o mouse (hover) e, no celular, ao tocar (tocar de novo tira o
 * destaque), para ver com facilidade quem tem a parte. Tocar num botão, link ou campo dentro da linha não
 * marca a linha. O espaçamento da linha vem do `className`.
 */
export function LinhaMarcavel({
  como = "li",
  className = "",
  children,
}: {
  como?: "li" | "div" | "p";
  className?: string;
  children: React.ReactNode;
}) {
  const [marcada, setMarcada] = useState(false);
  return createElement(
    como,
    {
      onClick: (e: React.MouseEvent) => {
        if ((e.target as HTMLElement).closest("button, a, select, input, textarea, label")) return;
        setMarcada((m) => !m);
      },
      className: `cursor-pointer transition-colors hover:bg-primaria-50 ${marcada ? "bg-primaria-100/70" : ""} ${className}`,
    },
    children,
  );
}
