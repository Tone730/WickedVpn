const C="wicked-mobile-v3";self.addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll([".","index.html","manifest.webmanifest","logo.svg","favicon.svg","icon.svg"]))));
self.addEventListener("fetch",e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));

self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k))))));
