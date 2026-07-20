const CACHE_NAME = "fanqie-yike-v2";
const APP_FILES = [
  "./",
  "./index.html",
  "./index.css",
  "./index.js",
  "./site.webmanifest",
  "./icons/favicon.png",
  "./icons/appletouch.png",
  "./icons/icon192.png",
  "./icons/icon512.png",
  "./icons/maskable192.png",
  "./icons/maskable512.png",
  "./sounds/focus-pluck.ogg",
  "./sounds/focus-glass.ogg",
  "./sounds/break-pizzicato.ogg",
  "./sounds/break-8bit.ogg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
