/*
 * VocalHire service worker.
 *
 * Deliberately conservative: this app is session-authenticated and every page
 * is personalised, so nothing that could leak one user's data to the next is
 * ever written to the cache. Only static assets are cached, plus a single
 * offline fallback page for navigations that fail.
 *
 * Bump CACHE_VERSION to force every client onto a fresh cache.
 */
const CACHE_VERSION = "v1";
const STATIC_CACHE = `vocalhire-static-${CACHE_VERSION}`;
const OFFLINE_URL = "/offline";

// The shell needed to render something useful with no network.
const PRECACHE_URLS = [
    OFFLINE_URL,
    "/logo.svg",
    "/star.svg",
    "/calendar.svg",
    "/tech.svg",
    "/ai-avatar.png",
    "/user-avatar.png",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches
            .open(STATIC_CACHE)
            // One bad URL must not fail the whole install, so each is added on
            // its own and failures are swallowed.
            .then((cache) =>
                Promise.all(
                    PRECACHE_URLS.map((url) =>
                        cache.add(new Request(url, { cache: "reload" })).catch(() => {})
                    )
                )
            )
            .then(() => self.skipWaiting())
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((key) => key.startsWith("vocalhire-") && key !== STATIC_CACHE)
                        .map((key) => caches.delete(key))
                )
            )
            .then(() => self.clients.claim())
    );
});

/** Hashed build output and images are safe and worth keeping. */
const isCacheableAsset = (url) =>
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/covers/") ||
    /\.(?:png|jpe?g|svg|webp|avif|gif|ico|woff2?)$/i.test(url.pathname);

self.addEventListener("fetch", (event) => {
    const { request } = event;

    if (request.method !== "GET") return;

    const url = new URL(request.url);

    // Cross-origin (Vapi, Daily, devicon CDN) goes straight to the network.
    if (url.origin !== self.location.origin) return;

    // Never cache server-rendered HTML, server actions, or API responses —
    // they carry per-user data.
    if (url.pathname.startsWith("/api/")) return;

    // Navigations: network first, offline page as the fallback.
    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request).catch(async () => {
                const cached = await caches.match(OFFLINE_URL);
                return (
                    cached ||
                    new Response("You are offline.", {
                        status: 503,
                        headers: { "Content-Type": "text/plain" },
                    })
                );
            })
        );
        return;
    }

    if (!isCacheableAsset(url)) return;

    // Static assets: cache first, refill in the background.
    event.respondWith(
        caches.match(request).then(
            (cached) =>
                cached ||
                fetch(request).then((response) => {
                    if (response && response.ok && response.type === "basic") {
                        const copy = response.clone();
                        caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
                    }
                    return response;
                })
        )
    );
});

// Lets the page activate an updated worker without a manual reload.
self.addEventListener("message", (event) => {
    if (event.data === "SKIP_WAITING") self.skipWaiting();
});
