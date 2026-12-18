// datencafe offline-shell service worker (split-01, PWA 2026-12-13):
// - navigations: network-first (index.html is no-cache per dist/.htaccess —
//   a stale shell must never serve, the SW falls back to cache only when
//   the network is unreachable)
// - static assets (vite-hashed chunks, img, fonts): cache-first, versioned
// - everything else (php/*, cross-origin datasets): pass-through, never cached
// v2 (2026-12-18): precache the title-bar logo so the installed app starts
// with the logo even offline (the pwa icons were already included)
const CACHE = "datencafe-shell-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([
      "/index.html",
      "/img/logo/pwa/icon-192.png",
      "/img/logo/pwa/icon-512.png",
      "/img/logo/datencafe.svg",
      "/fonts/material-icons.woff2",
      "/manifest.webmanifest",
    ])).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return; // POST/logins pass through
  if (url.origin !== self.location.origin) return; // datasets/portals pass through
  if (url.pathname.startsWith("/php/")) return; // the API proxy never caches

  // SPA navigation: network-first, cache fallback (offline shell)
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((r) => {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy)).catch(() => {});
          return r;
        })
        .catch(() => caches.match(event.request).then((hit) => hit ?? caches.match("/index.html")))
    );
    return;
  }

  // static assets: cache-first (serialized build content)
  event.respondWith(
    caches.match(event.request).then((hit) =>
      hit ??
      fetch(event.request).then((r) => {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put(event.request, copy)).catch(() => {});
        return r;
      })
    )
  );
});
