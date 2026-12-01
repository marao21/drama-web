/**
 * Service worker: guarda só a casca do app, para abrir instantâneo e sobreviver
 * a uma conexão ruim. Nada de /api e nada do YouTube passa por aqui — catálogo
 * e vídeo são sempre buscados ao vivo.
 */

const CACHE = "drama-casca-v2";
const CASCA = ["./", "./index.html", "./assets/style.css", "./assets/conta.js", "./assets/app.js", "./manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CASCA))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((chaves) => Promise.all(chaves.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const pedido = event.request;
  if (pedido.method !== "GET") return;

  const url = new URL(pedido.url);
  if (url.origin !== location.origin) return; // capas e player vêm do YouTube
  if (url.pathname.startsWith("/api/")) return; // catálogo sempre ao vivo

  // Rede primeiro: quem tem internet vê sempre a versão nova do app, e o cache
  // é só a rede de segurança para quando não há conexão nenhuma.
  event.respondWith(
    fetch(pedido)
      .then((resposta) => {
        if (resposta && resposta.ok) {
          const copia = resposta.clone();
          caches.open(CACHE).then((cache) => cache.put(pedido, copia));
        }
        return resposta;
      })
      .catch(() => caches.match(pedido))
  );
});
