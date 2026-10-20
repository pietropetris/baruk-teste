"use client";

import { useEffect } from "react";
import { LogOut } from "lucide-react";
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

/**
 * Botão Sair. A cópia de Registrar horas guardada para uso offline continua no
 * aparelho (como o diário, que já fica no localStorage): sem internet, as horas
 * podem ser registradas mesmo depois de sair. O próximo login a substitui.
 */
export function BotaoSair() {
  return (
    <button
      type="submit"
      title="Sair"
      className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    >
      <LogOut className="size-4" />
      <span className="hidden sm:inline">Sair</span>
    </button>
  );
}
