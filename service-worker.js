/*
 * PWA caching is temporarily disabled during development.
 *
 * This file unregisters any previously installed service worker
 * and removes the old application caches. No files are cached.
 */

self.addEventListener("install", event => {
    self.skipWaiting();
});

self.addEventListener("activate", event => {
    event.waitUntil(
        (async () => {
            const cacheNames = await caches.keys();

            await Promise.all(
                cacheNames
                    .filter(cacheName => cacheName.startsWith("knack-mobile-"))
                    .map(cacheName => caches.delete(cacheName))
            );

            await self.registration.unregister();
            await self.clients.claim();
        })()
    );
});
