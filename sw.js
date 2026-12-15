// Offline support: app shell and food list are cached; product lookups always go to the network.
const CACHE = "thali-sense-v3";
const SHELL = ["./", "index.html", "css/app.css", "js/app.js", "js/core.js", "js/analyze.js", "js/scanner.js", "js/scanview.js", "js/plate.js", "js/me.js", "js/config.js", "js/cloud.js", "js/samples.js", "data/foods.json", "vendor/zxing-library-0.21.3.min.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  // network first so updates show up, cache as fallback for offline
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match("index.html"))));
});
