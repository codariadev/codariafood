const CACHE = "codariafood-v1";
const ESSENCIAL = ["/offline.html", "/manifest.webmanifest", "/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];
self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ESSENCIAL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (evento) => {
  evento.waitUntil(caches.keys().then((chaves) => Promise.all(chaves.filter((chave) => chave !== CACHE).map((chave) => caches.delete(chave)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== "GET" || url.pathname.startsWith("/api/")) return;
  if (evento.request.mode === "navigate") {
    evento.respondWith(fetch(evento.request).catch(() => caches.match("/offline.html")));
    return;
  }
  evento.respondWith(caches.match(evento.request).then((guardado) => guardado || fetch(evento.request).then((resposta) => {
    if (resposta.ok && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === "/icon.svg")) {
      const copia = resposta.clone();
      caches.open(CACHE).then((cache) => cache.put(evento.request, copia));
    }
    return resposta;
  })));
});
self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  evento.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
    if (janelas[0]) return janelas[0].focus();
    return clients.openWindow("/");
  }));
});
