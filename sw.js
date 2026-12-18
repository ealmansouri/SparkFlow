"use strict";
importScripts("./dist/precache.js");
const prefix = "sparkflow-shell:" + self.registration.scope + ":";
const name = prefix + version;
const urls = new Set(
  assets.map((path) => new URL(path, self.registration.scope).href),
);
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(name)
      .then((cache) =>
        cache.addAll(
          [...urls].map((url) => new Request(url, { cache: "reload" })),
        ),
      ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== name) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url =
    event.request.url === self.registration.scope
      ? self.registration.scope + "index.html"
      : event.request.url;
  if (urls.has(url))
    event.respondWith(
      caches
        .open(name)
        .then(
          async (cache) => (await cache.match(url)) || fetch(event.request),
        ),
    );
});
