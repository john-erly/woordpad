const CACHE = "woordpad-v3";

const OFFLINE_SPLASH = `<!doctype html><html lang="af"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Woordpad</title><body style="margin:0;min-height:100dvh;display:grid;place-items:center;background:#17639A;color:#F4EFE6;font-family:sans-serif;text-align:center;padding:24px"><main><h1 style="font-weight:700">Woordpad</h1><p>Geen netwerk nie. Maak dit een keer oop met 'n verbinding.</p></main>`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(async (cache) => {
        await cache.add(new Request("/", { credentials: "same-origin" })).catch(() => undefined);
        await cache.add(new Request("/offline.html", { credentials: "same-origin" })).catch(() => undefined);
      })
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (data.type !== "cache-urls" || !Array.isArray(data.urls)) return;
  event.waitUntil(cacheUrls(data.urls));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isSkipped(url.pathname)) return;

  if (isAsset(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
  }
});

function isSkipped(pathname) {
  return (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/_server") ||
    pathname === "/sw.js"
  );
}

function isAsset(pathname) {
  return (
    pathname.startsWith("/assets/") ||
    pathname === "/favicon.svg" ||
    pathname === "/og.jpg" ||
    pathname === "/x-banner.jpg" ||
    pathname.startsWith("/splash/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/favicon-48.png" ||
    pathname.startsWith("/__grok/icon")
  );
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    try {
      await cache.put(request, response.clone());
    } catch {
      // A redirected or opaque body cannot be stored. The network response still stands.
    }
  }
  return response;
}

async function networkFirst(request) {
  const url = new URL(request.url);
  const bypass = url.searchParams.has("sync");
  const cache = await caches.open(CACHE);
  try {
    const response = bypass
      ? await fetch(url.href, { cache: "reload", credentials: "same-origin" })
      : await fetch(request);
    if (response.ok && !bypass) {
      try {
        await cache.put(request, response.clone());
      } catch {
        // Ignore bodies the Cache API refuses.
      }
    }
    return response;
  } catch {
    const cached = (await cache.match(request)) ?? (await cache.match("/"));
    if (cached) return cached;
    const splash = await cache.match("/offline.html");
    if (splash) return splash;
    return new Response(OFFLINE_SPLASH, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
}

async function cacheUrls(urls) {
  const cache = await caches.open(CACHE);
  await Promise.all(
    urls.map(async (raw) => {
      let url;
      try {
        url = new URL(raw, self.location.origin);
      } catch {
        return;
      }
      if (url.origin !== self.location.origin || isSkipped(url.pathname)) return;
      try {
        const response = await fetch(new Request(url.href, { credentials: "same-origin" }));
        if (response.ok) await cache.put(url.href, response);
      } catch {
        // Leave the cache as it is if this file cannot be fetched.
      }
    }),
  );
}
