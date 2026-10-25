"use client";

import { useEffect } from "react";
import { aplicarTema, CHAVE_TEMA, lerPreferencia } from "@/lib/tema";

/**
 * Mantém o tema em dia depois que a página abriu: no modo automático, segue
 * a troca de claro/escuro do aparelho; e acompanha a escolha feita em outra aba.
 */
export function SincronizarTema() {
  useEffect(() => {
    const sistema = window.matchMedia("(prefers-color-scheme: dark)");
    const aoMudarSistema = () => {
      if (lerPreferencia() === "automatico") aplicarTema("automatico");
    };
    const aoMudarOutraAba = (e: StorageEvent) => {
      if (e.key === CHAVE_TEMA) aplicarTema();
    };
    sistema.addEventListener("change", aoMudarSistema);
    window.addEventListener("storage", aoMudarOutraAba);
    return () => {
      sistema.removeEventListener("change", aoMudarSistema);
      window.removeEventListener("storage", aoMudarOutraAba);
    };
  }, []);
  return null;
}
