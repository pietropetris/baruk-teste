"use client";

import { useEffect } from "react";

/**
 * Cartão do formulário de horário. No desktop fica ao lado da lista (preso ao topo, com borda forte);
 * no celular e no tablet cobre a tela inteira, com os botões presos à base (o formulário recebe `rodapeFixo`).
 */
export function PainelHorario({ children }: { children: React.ReactNode }) {
  // Tela cheia (abaixo de "lg"): a página de trás não rola.
  useEffect(() => {
    const pequena = window.matchMedia("(max-width: 1023px)");
    const anterior = document.body.style.overflow;
    if (pequena.matches) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = anterior;
    };
  }, []);

  return (
    <aside
      className="fixed top-0 right-0 bottom-0 left-0 z-50 overflow-y-auto overscroll-contain bg-marfim px-4 pt-5 sm:px-6 lg:sticky lg:top-6 lg:right-auto lg:bottom-auto lg:left-auto lg:z-auto lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto lg:rounded-3xl lg:border-2 lg:border-primaria-700 lg:bg-white lg:p-6"
      aria-label="Horário"
    >
      {children}
    </aside>
  );
}
