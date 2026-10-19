// Service worker do Baruk: recebe as notificações (Web Push), abre o app no
// lugar certo ao tocar nelas e guarda o necessário para "Registrar horas" (/horas) abrir
// sem internet. Servido em /sw.js sem cache (next.config.ts).
//
// Modo offline só quando registrado como /sw.js?offline=1 (lib/service-worker.ts,
// em produção):
// - /_next/static e /icones: guardados ao carregar (os nomes mudam a cada versão);
// - páginas de PAGINAS_OFFLINE: rede primeiro; sem rede, a última cópia guardada;
// - outras páginas sem rede: aviso "Sem conexão" com atalho para Registrar horas.
// Nada mais passa pelo service worker (dados, Server Actions, Supabase).

const OFFLINE = new URL(self.location.href).searchParams.get("offline") === "1";
const CACHE_ESTATICOS = "baruk-estaticos-v1";
const CACHE_PAGINAS = "baruk-paginas-v1"; // apagado ao sair (app/(app)/service-worker.tsx)
const PAGINAS_OFFLINE = ["/horas"];

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    (async () => {
      const manter = OFFLINE ? [CACHE_ESTATICOS, CACHE_PAGINAS] : [];
      for (const nome of await caches.keys()) {
        if (nome.startsWith("baruk-") && !manter.includes(nome)) await caches.delete(nome);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (evento) => {
  if (!OFFLINE) return;
  const req = evento.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icones/")) {
    evento.respondWith(primeiroCache(req));
    return;
  }
  if (req.mode !== "navigate") return;

  if (PAGINAS_OFFLINE.includes(url.pathname)) {
    evento.respondWith(primeiroRede(evento));
    return;
  }
  evento.respondWith(fetch(req).catch(() => paginaSemConexao()));
});

async function primeiroCache(req) {
  const cache = await caches.open(CACHE_ESTATICOS);
  const guardada = await cache.match(req);
  if (guardada) return guardada;
  const resposta = await fetch(req);
  if (resposta.ok) cache.put(req, resposta.clone());
  return resposta;
}

async function primeiroRede(evento) {
  const req = evento.request;
  const cache = await caches.open(CACHE_PAGINAS);
  try {
    const resposta = await fetch(req);
    // Só guarda a página de quem está logado (sem login, o servidor redireciona).
    // Guarda em paralelo: a página aparece enquanto ainda chega.
    if (resposta.ok && !resposta.redirected) {
      evento.waitUntil(cache.put(new URL(req.url).pathname, resposta.clone()));
    }
    return resposta;
  } catch {
    return (await cache.match(new URL(req.url).pathname)) ?? paginaSemConexao();
  }
}

function paginaSemConexao() {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Sem conexão · Baruk</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f0e5;color:#0f172a;font-family:system-ui,sans-serif;padding:24px}
main{max-width:360px;text-align:center}h1{font-size:1.25rem}p{color:#475569;line-height:1.5}
a{display:inline-block;margin-top:8px;background:#173d35;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:600}</style></head>
<body><main><h1>Sem conexão</h1><p>Esta parte do Baruk precisa de internet. As suas horas podem ser registradas mesmo sem conexão.</p>
<a href="/horas">Abrir Registrar horas</a></main></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

self.addEventListener("push", (evento) => {
  let aviso = { titulo: "Baruk", texto: "", caminho: "/" };
  try {
    aviso = { ...aviso, ...evento.data.json() };
  } catch {
    // Notificação sem dados no formato esperado: mostra o padrão.
  }
  evento.waitUntil(
    self.registration.showNotification(aviso.titulo, {
      body: aviso.texto,
      icon: "/icones/icone-192.png",
      badge: "/icones/badge-96.png",
      lang: "pt-BR",
      data: { caminho: aviso.caminho },
    }),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const url = new URL(evento.notification.data?.caminho ?? "/", self.location.origin).href;
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      // Reaproveita uma janela do Baruk aberta; senão, abre uma nova.
      for (const janela of janelas) {
        if (new URL(janela.url).origin === self.location.origin && "focus" in janela) {
          return janela.navigate(url).then((j) => (j ?? janela).focus());
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
