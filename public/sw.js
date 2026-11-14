// Service worker do Baruk: recebe as notificações (Web Push), abre o app no
// lugar certo ao tocar nelas e guarda o necessário para "Registrar horas" (/horas) abrir
// sem internet. Servido em /sw.js sem cache (next.config.ts).
//
// Modo offline só quando registrado como /sw.js?offline=1 (lib/service-worker.ts,
// em produção):
// - /_next/static e /icones: guardados ao carregar (os nomes mudam a cada versão);
// - páginas de PAGINAS_OFFLINE: rede primeiro; sem rede, a última cópia guardada;
// - outras páginas sem rede: vão para Registrar horas (a cópia guardada); sem
//   cópia, aviso "Sem conexão". A cópia fica mesmo depois de sair (sem internet,
//   dá para registrar horas sem login, desde que o app já tenha sido aberto
//   logado neste aparelho).
// - /campo-territorio: igual, mas só depois do botão "Baixar para usar sem internet"
//   (mensagem guardar-pagina); o mapa-base guardado (cache baruk-mapa-v1) é
//   devolvido nos pedidos a outros endereços, que sem cópia seguem para a rede.
// Do mesmo domínio, nada mais passa pelo service worker (dados, Server Actions).
//
// O navegador só instala um worker novo se o texto deste arquivo mudar; o CSP do
// worker em uso é o do cabeçalho de quando ele foi instalado. Ao mudar o CSP em
// next.config.ts, altere também a versão abaixo.
// versão: 2 (CSP com connect-src https:)

const OFFLINE = new URL(self.location.href).searchParams.get("offline") === "1";
const CACHE_ESTATICOS = "baruk-estaticos-v1";
const CACHE_PAGINAS = "baruk-paginas-v1";
const PAGINAS_OFFLINE = ["/horas"];
// Guardadas só quando a pessoa pede ("Baixar para usar sem internet" em
// /campo-territorio): rede primeiro e, sem rede, a última cópia.
const PAGINAS_SOB_DEMANDA = ["/campo-territorio"];
const CACHE_MAPA = "baruk-mapa-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    (async () => {
      const manter = OFFLINE ? [CACHE_ESTATICOS, CACHE_PAGINAS, CACHE_MAPA] : [];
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
  if (url.origin !== self.location.origin) {
    // Mapa-base guardado para o território sem internet (lib/territorios/offline.ts):
    // só responde com o que foi guardado; o resto segue direto para a rede.
    evento.respondWith(
      caches
        .open(CACHE_MAPA)
        .then((c) => c.match(req.url))
        .then((guardada) => guardada ?? fetch(req)),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icones/")) {
    evento.respondWith(primeiroCache(req));
    return;
  }
  if (req.mode !== "navigate") {
    // Troca de tela dentro do app (dados RSC). Sem rede, o Next espera a
    // conexão voltar e a tela não muda; uma resposta que não é RSC faz o Next
    // carregar a página inteira, que cai em semRede (Registrar horas).
    // Pré-carregamentos ficam de fora (falham em silêncio).
    if (req.headers.get("RSC") === "1" && !req.headers.has("Next-Router-Prefetch")) {
      evento.respondWith(
        fetch(req).catch(() => new Response("", { status: 503, headers: { "Content-Type": "text/plain" } })),
      );
    }
    return;
  }

  if (PAGINAS_OFFLINE.includes(url.pathname) || PAGINAS_SOB_DEMANDA.includes(url.pathname)) {
    evento.respondWith(primeiroRede(evento));
    return;
  }
  evento.respondWith(fetch(req).catch(() => semRede()));
});

/** Página sem rede: encaminha para a cópia de Registrar horas, se houver. */
async function semRede() {
  const temHoras = await (await caches.open(CACHE_PAGINAS)).match("/horas");
  return temHoras ? Response.redirect(new URL("/horas", self.location.origin).href, 302) : paginaSemConexao();
}

// A página logada pede para guardar as páginas offline (app/(app)/service-worker.tsx).
// Necessário porque o app quase nunca carrega /horas como página inteira: abre
// em "/" e troca de tela sem recarregar, e só a carga inteira passa por primeiroRede.
self.addEventListener("message", (evento) => {
  if (!OFFLINE) return;
  if (evento.data?.tipo === "guardar-offline") evento.waitUntil(guardarPaginasOffline());
  // Página sob demanda: o território sem internet (botão "Baixar para usar sem internet").
  if (evento.data?.tipo === "guardar-pagina" && PAGINAS_SOB_DEMANDA.includes(evento.data.caminho)) {
    evento.waitUntil(guardarPaginasOffline([evento.data.caminho]));
  }
});

/** Baixa as páginas indicadas (padrão: PAGINAS_OFFLINE) e os arquivos /_next/static que elas usam. */
async function guardarPaginasOffline(caminhos = PAGINAS_OFFLINE) {
  const paginas = await caches.open(CACHE_PAGINAS);
  const estaticos = await caches.open(CACHE_ESTATICOS);
  for (const caminho of caminhos) {
    try {
      const resposta = await fetch(caminho, { credentials: "same-origin", cache: "no-store" });
      // Sem login, o servidor redireciona: não guarda.
      if (!resposta.ok || resposta.redirected) continue;
      const html = await resposta.clone().text();
      await paginas.put(caminho, resposta);
      // Scripts e estilos aparecem no HTML e nos dados da página ("static/chunks/…").
      const arquivos = new Set();
      for (const [achado] of html.matchAll(/(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\\\s)]+/g)) {
        arquivos.add(achado.startsWith("/") ? achado : `/_next/${achado}`);
      }
      await Promise.all(
        [...arquivos].map(async (arquivo) => {
          if (await estaticos.match(arquivo, { ignoreSearch: true })) return;
          const r = await fetch(arquivo);
          if (r.ok) await estaticos.put(arquivo, r);
        }),
      );
    } catch {
      // Sem rede: fica a cópia anterior.
    }
  }
}

async function primeiroCache(req) {
  const cache = await caches.open(CACHE_ESTATICOS);
  // Os nomes dos arquivos já mudam a cada versão; a consulta (?dpl=…) não importa.
  const guardada = await cache.match(req, { ignoreSearch: true });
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

/** Aviso sem conexão, quando não há cópia de Registrar horas neste aparelho. */
function paginaSemConexao() {
  const corpo = `<p>O Baruk precisa de internet agora.</p>
<p>Para registrar horas sem conexão, abra o Baruk uma vez com internet e com o login feito: depois disso, Registrar horas abre mesmo sem internet neste aparelho.</p>`;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Sem conexão · Baruk</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f0e5;color:#0f172a;font-family:system-ui,sans-serif;padding:24px}
main{max-width:360px;text-align:center}h1{font-size:1.25rem}p{color:#475569;line-height:1.5}</style></head>
<body><main><h1>Sem conexão</h1>${corpo}</main></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

self.addEventListener("push", (evento) => {
  let aviso = { titulo: "Baruk", texto: "", caminho: "/" };
  try {
    aviso = { ...aviso, ...evento.data.json() };
  } catch {
    // Notificação sem dados no formato esperado: mostra o padrão.
  }
  // Lembretes das funções: a repetição substitui o aviso anterior (marca) e
  // traz os botões "Já fiz" / "Me lembre de novo" (o iPhone não mostra
  // botões: tocar abre Configurações, onde estão os mesmos).
  const respostas = aviso.respostas;
  evento.waitUntil(
    self.registration.showNotification(aviso.titulo, {
      body: aviso.texto,
      icon: "/icones/icone-192.png",
      badge: "/icones/badge-96.png",
      lang: "pt-BR",
      ...(aviso.marca ? { tag: aviso.marca, renotify: true } : {}),
      ...(respostas
        ? {
            actions: [
              { action: "feito", title: respostas.feito },
              { action: "adiar", title: respostas.adiar },
            ],
          }
        : {}),
      data: { caminho: aviso.caminho, chave: respostas?.chave },
    }),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  const chave = evento.notification.data?.chave;
  if (chave && (evento.action === "feito" || evento.action === "adiar")) {
    evento.waitUntil(
      fetch("/api/notificacoes/responder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chave, resposta: evento.action }),
      }).catch(() => {
        // Sem rede: o lembrete volta no próximo horário e pode ser respondido em Configurações.
      }),
    );
    return;
  }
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
