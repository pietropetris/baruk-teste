// Registro do service worker (public/sw.js), usado pelas notificações e pelo
// modo offline. Um endereço só para todos: registrar outro endereço no mesmo
// escopo trocaria o service worker. No desenvolvimento o modo offline fica
// desligado (os arquivos mudam a cada edição e o cache mostraria versões velhas).

export const SW_URL = process.env.NODE_ENV === "production" ? "/sw.js?offline=1" : "/sw.js";

/** Caches com páginas da pessoa logada; apagados ao sair. */
export const CACHE_PAGINAS = "baruk-paginas-v1";

export function registrarServiceWorker() {
  return navigator.serviceWorker.register(SW_URL, { scope: "/", updateViaCache: "none" });
}
