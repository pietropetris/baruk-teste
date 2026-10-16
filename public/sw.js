// Service worker do Baruk: recebe as notificações (Web Push) e abre o app no
// lugar certo ao tocar nelas. Servido em /sw.js sem cache (next.config.ts).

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
