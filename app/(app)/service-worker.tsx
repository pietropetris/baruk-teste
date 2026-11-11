"use client";

import { useEffect } from "react";
import { registrarServiceWorker } from "@/lib/service-worker";

/** Registra o service worker em produção, para "Registrar horas" abrir sem internet. */
export function RegistrarServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    registrarServiceWorker()
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Guarda Registrar horas para abrir sem internet. Sempre, mesmo em
        // /horas: o app costuma chegar lá sem recarregar a página (após o
        // login, pelas abas), e só a carga inteira passaria pelo cache.
        reg.active?.postMessage({ tipo: "guardar-offline" });
      })
      .catch(() => {
        // Sem service worker o app funciona normalmente, só não abre offline.
      });
  }, []);
  return null;
}
