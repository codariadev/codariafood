const CACHE = "codariafood-v2";
const ESSENCIAL = ["/offline.html", "/manifest.webmanifest", "/api/icone?tamanho=192", "/api/icone?tamanho=512"];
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
    // F5 com o servidor reiniciando/atualizando nao pode ficar pendurado
    // nem preso: espera no maximo 8s e cai para a tela de recuperacao,
    // que procura o caixa sozinha e entra quando ele responder.
    const controle = new AbortController();
    const limite = setTimeout(() => controle.abort(), 8000);
    evento.respondWith(fetch(evento.request, { signal: controle.signal }).then((resposta) => { clearTimeout(limite); return resposta; }).catch(() => { clearTimeout(limite); return caches.match("/offline.html"); }));
    return;
  }
  evento.respondWith(caches.match(evento.request).then((guardado) => guardado || fetch(evento.request).then((resposta) => {
    if (resposta.ok && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/"))) {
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
