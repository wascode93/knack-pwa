
/* =================================
   KNACK MOBILE
   Service Worker
================================= */

// Change this version when updating
// your application files.

const CACHE_NAME = "knack-mobile-v10";

// Files to cache for offline access.

const APP_FILES = [
    "./",
    "./index.html",
    "./pages/homecells.html",\n    "./pages/new-homecell-report.html",
    "./pages/homecell-reports.html",
    "./js/homecell-data.js",
    "./js/homecells.js",\n    "./js/new-homecell-report.js",
    "./js/homecell-reports.js",
    "./style.css",\n    "./css/new-homecell-report.css",
    "./js/app.js",
    "./css/header.css",
    "./components/header.html",
    "./js/header.js",
    "./manifest.json",
    "./assets/icon-192.png",
    "./assets/icon-512.png"
];


// INSTALL EVENT
// Save application files in the cache.

self.addEventListener("install", function (event) {

    event.waitUntil(

        caches.open(CACHE_NAME).then(function (cache) {

            return cache.addAll(APP_FILES);

        })

    );

    self.skipWaiting();

});


// ACTIVATE EVENT
// Remove old application caches.

self.addEventListener("activate", function (event) {

    event.waitUntil(

        caches.keys().then(function (cacheNames) {

            return Promise.all(

                cacheNames.map(function (cacheName) {

                    if (
                        cacheName !== CACHE_NAME &&
                        cacheName.startsWith("knack-mobile-")
                    ) {

                        return caches.delete(cacheName);

                    }

                })

            );

        })

    );

    self.clients.claim();

});


// FETCH EVENT
// Serve cached application files when available.

self.addEventListener("fetch", function (event) {

    const request = event.request;

    // Only handle GET requests from this origin.

    if (
        request.method !== "GET" ||
        new URL(request.url).origin !== self.location.origin
    ) {

        return;

    }

    event.respondWith(

        caches.match(request).then(function (cachedResponse) {

            if (cachedResponse) {

                return cachedResponse;

            }

            return fetch(request);

        })

    );

});
