// HostelKart service worker: serve saved files instantly, refresh them in the background
const CACHE = "hk-v6";
const SHELL = ["/", "/index.html", "/style.css", "/script.js", "/img/hostel.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u))))); self.skipWaiting(); });
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET" || (new URL(r.url).origin !== location.origin && r.destination !== "image")) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(r);
    const fresh = fetch(r).then((res) => { if (res.ok || res.type === "opaque") c.put(r, res.clone()); return res; });
    if (!hit) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  }));
});
