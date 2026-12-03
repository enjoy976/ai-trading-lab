// STRYX service worker — "network-first": хэрэглэгч үргэлж хамгийн шинэ сайтыг харна.
// Кэш нь зөвхөн интернэт тасарсан үед нөөц болно. /api/ хүсэлтийг огт кэшлэхгүй.
const CACHE = "stryx-v1";

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/dashboard.html", "/icons/icon-192.png"])).catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;       // гадны (Supabase, TradingView...) хүсэлтэд оролцохгүй
  if (url.pathname.startsWith("/api/")) return;      // AI, ханш, мэдээ гэх мэт бодит цагийн өгөгдөл

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
        .catch(() => caches.match(req).then((r) => r || caches.match("/dashboard.html")))
    );
    return;
  }

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && /\.(js|css|png|svg|json|woff2?)$/.test(url.pathname)) {
          const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
