"use client";

import { useEffect } from "react";
import { aplicarTema, CHAVE_ALTERNADO, CHAVE_TEMA, lerAlternado, lerPreferencia, salvarAlternado } from "@/lib/tema";

/**
 * Mantém o tema em dia depois que a página abriu: no modo automático, segue
 * a troca de claro/escuro do aparelho; no alternado, confere a hora a cada
 * minuto (e ao voltar para a aba) e refaz o nascer/pôr do sol de cada dia;
 * e acompanha a escolha feita em outra aba.
 */
export function SincronizarTema() {
  useEffect(() => {
    const sistema = window.matchMedia("(prefers-color-scheme: dark)");
    const aoMudarSistema = () => {
      if (lerPreferencia() === "automatico") aplicarTema("automatico");
    };
    const aoMudarOutraAba = (e: StorageEvent) => {
      if (e.key === CHAVE_TEMA || e.key === CHAVE_ALTERNADO) aplicarTema();
    };
    let diaDoSol = "";
    const conferirAlternado = () => {
      if (lerPreferencia() !== "alternado") return;
      const hoje = new Date().toDateString();
      const c = lerAlternado();
      if (c.modo === "sol" && hoje !== diaDoSol) {
        diaDoSol = hoje;
        salvarAlternado(c); // recalcula o nascer e o pôr do sol de hoje
      }
      aplicarTema("alternado");
    };
    const aoVoltar = () => {
      if (document.visibilityState === "visible") conferirAlternado();
    };
    conferirAlternado();
    const relogio = window.setInterval(conferirAlternado, 60_000);
    sistema.addEventListener("change", aoMudarSistema);
    window.addEventListener("storage", aoMudarOutraAba);
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      window.clearInterval(relogio);
      sistema.removeEventListener("change", aoMudarSistema);
      window.removeEventListener("storage", aoMudarOutraAba);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, []);
  return null;
}
