"use client";

import { useEffect } from "react";
import { LogOut } from "lucide-react";
import { CACHE_PAGINAS, registrarServiceWorker } from "@/lib/service-worker";

/** Registra o service worker em produção, para "Registrar horas" abrir sem internet. */
export function RegistrarServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    registrarServiceWorker()
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Guarda Registrar horas para abrir sem internet (em /horas a própria
        // carga já guarda). Roda a cada abertura do app, logado.
        if (location.pathname !== "/horas") reg.active?.postMessage({ tipo: "guardar-offline" });
      })
      .catch(() => {
        // Sem service worker o app funciona normalmente, só não abre offline.
      });
  }, []);
  return null;
}

/**
 * Botão Sair: antes de sair, apaga as páginas guardadas para uso offline
 * (são da pessoa logada; num aparelho compartilhado, outra não deve vê-las).
 */
export function BotaoSair() {
  return (
    <button
      type="submit"
      title="Sair"
      onClick={() => {
        if ("caches" in window) void caches.delete(CACHE_PAGINAS);
      }}
      className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    >
      <LogOut className="size-4" />
      <span className="hidden sm:inline">Sair</span>
    </button>
  );
}
