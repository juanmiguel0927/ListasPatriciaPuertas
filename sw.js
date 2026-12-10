const CACHE_NAME = 'lista-pato-v34';
const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './ICO.jpeg',
    './manifest.json',
    './css/styles.css',
    './js/data-students.js',
    './js/config.js',
    './js/storage.js',
    './js/firebase-sync.js',
    './js/calculations.js',
    './js/ui-table.js',
    './js/ui-modals.js',
    './js/export.js',
    './js/sismac.js',
    './js/share.js',
    './js/voice.js',
    './js/main.js',
    './vendor/tailwindcss.js',
    './vendor/html2canvas.min.js',
    './vendor/jspdf.umd.min.js',
    './vendor/jszip.min.js',
    './vendor/pdf.min.js',
    './vendor/chart.umd.min.js',
    './vendor/fontawesome/css/all.min.css',
    './vendor/fontawesome/webfonts/fa-solid-900.woff2',
    './vendor/fontawesome/webfonts/fa-regular-400.woff2',
    './vendor/fontawesome/webfonts/fa-brands-400.woff2'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(ASSETS_TO_CACHE))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;

    // Librerías vendor/ pesadas: Cache-First (casi nunca cambian)
    if (url.pathname.includes('/vendor/')) {
        event.respondWith(
            caches.match(event.request).then(cached => cached || fetch(event.request).then(res => {
                if (res && res.status === 200) {
                    const clone = res.clone();
                    caches.open(CACHE_NAME).then(c => c.put(event.request, clone));
                }
                return res;
            }))
        );
        return;
    }

    // Archivos de la app (HTML, CSS, JS): Network-First con respaldo offline
    event.respondWith(
        fetch(event.request).then(response => {
            if (response && response.status === 200) {
                const clone = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
            }
            return response;
        }).catch(() => caches.match(event.request))
    );
});
