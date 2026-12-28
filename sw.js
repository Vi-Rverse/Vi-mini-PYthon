const CACHE_NAME = "mini-python-v29";
const ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./py-worker.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png"
];

const pendingStdin = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data && data.type === "stdin-response" && pendingStdin.has(data.id)) {
    const resolve = pendingStdin.get(data.id);
    pendingStdin.delete(data.id);
    resolve(
      new Response(data.cancelled ? "" : String(data.value || ""), {
        status: 200,
        headers: {
          "Content-Type": "text/plain",
          "X-Stdin": "1",
          "X-Stdin-Cancelled": data.cancelled ? "1" : "0"
        }
      })
    );
  }
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.endsWith("/__stdin_wait")) {
    const promptText = url.searchParams.get("prompt") || "";
    const id = Math.random().toString(36).slice(2) + Date.now();
    event.respondWith(
      new Promise(async (resolve) => {
        pendingStdin.set(id, resolve);
        const clients = await self.clients.matchAll({ type: "window" });
        for (const client of clients) {
          client.postMessage({ type: "stdin-request", id, prompt: promptText });
        }
      })
    );
    return;
  }

  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok && event.request.url.startsWith(self.location.origin)) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
