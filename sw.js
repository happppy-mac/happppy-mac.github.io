// MQA MacLite Service Worker：缓存本站静态资源，让页面可离线打开、二次访问更快。
// API 请求（其他域名）不经过缓存。
const VERSION = 'mqa-v4';
const CORE = [
    './',
    './index.html',
    './software.html',
    './popular.html',
    './contact.html',
    './account.html',
    './submit.html',
    './app.html',
    './fonts/inter-latin.woff2',
    './fonts/inter-latin-ext.woff2',
    './icons/icon-192.png',
    './manifest.webmanifest'
];

self.addEventListener('install', function (event) {
    event.waitUntil(
        caches.open(VERSION).then(function (cache) {
            // 逐个缓存，某个资源失败不影响整体
            return Promise.all(CORE.map(function (url) { return cache.add(url).catch(function () {}); }));
        }).then(function () { return self.skipWaiting(); })
    );
});

self.addEventListener('activate', function (event) {
    event.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(keys.filter(function (key) { return key !== VERSION; }).map(function (key) { return caches.delete(key); }));
        }).then(function () { return self.clients.claim(); })
    );
});

self.addEventListener('fetch', function (event) {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    if (request.mode === 'navigate') {
        // 页面：网络优先，断网时用缓存兜底
        event.respondWith(
            fetch(request).then(function (response) {
                const copy = response.clone();
                caches.open(VERSION).then(function (cache) { cache.put(request, copy); }).catch(function () {});
                return response;
            }).catch(function () {
                return caches.match(request).then(function (cached) {
                    return cached || caches.match('./index.html');
                });
            })
        );
        return;
    }

    // 静态资源：先用缓存，同时后台更新
    event.respondWith(
        caches.match(request).then(function (cached) {
            const network = fetch(request).then(function (response) {
                if (response && response.ok) {
                    const copy = response.clone();
                    caches.open(VERSION).then(function (cache) { cache.put(request, copy); }).catch(function () {});
                }
                return response;
            }).catch(function () { return cached; });
            return cached || network;
        })
    );
});
