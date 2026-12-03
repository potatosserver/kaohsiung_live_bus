// service-worker.js (v19：修正 Cloudflare Pages /index.html 308 轉址導致 SW 導覽被擋問題，統一快取與請求 '/')

const CORE_CACHE_NAME = 'kaohsiung-bus-core-v19';
const DYNAMIC_CACHE_NAME = 'kaohsiung-bus-dynamic-v19';
const PRECACHE_NAME = 'kaohsiung-bus-precache-v19';

// 核心 App Shell 與模組資源（Cloudflare Pages 會將 /index.html 308 轉址至 /，因此僅快取 '/'）
const CORE_ASSETS = [
    '/',
    '/css/common.css',
    '/css/home.css',
    '/css/search.css',
    '/css/route.css',
    '/css/favorites.css',
    '/js/config.js',
    '/js/i18n.js',
    '/js/router.js',
    '/js/app.js',
    '/js/api.js',
    '/js/favorites-store.js',
    '/js/ui-common.js',
    '/js/pages/home.js',
    '/js/pages/search.js',
    '/js/pages/route.js',
    '/js/pages/favorites.js',
    '/js/pages/settings.js',
    '/manifest.json',
    '/icons/icon.ico',
    '/icons/icon-192x192.png',
    '/icons/icon-512x512.png'
];

const PRECACHE_ASSETS = [
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+TC:wght@400;500;700&family=Montserrat:wght@700&display=swap',
    'https://fonts.googleapis.com/icon?family=Material+Icons&display=swap',
    'https://fonts.googleapis.com/icon?family=Material+Icons+Outlined&display=swap',
    'https://cdn.tailwindcss.com'
];

// 安裝事件：快取所有核心和預先快取的資源
self.addEventListener('install', (event) => {
    event.waitUntil(
        Promise.all([
            caches.open(CORE_CACHE_NAME).then(cache =>
                Promise.all(
                    CORE_ASSETS.map(url => cache.add(url).catch(err => console.warn(`Failed to cache core ${url}:`, err)))
                )
            ),
            caches.open(PRECACHE_NAME).then(cache =>
                Promise.all(
                    PRECACHE_ASSETS.map(url => cache.add(url).catch(err => console.warn(`Failed to cache ${url}:`, err)))
                )
            )
        ]).then(() => self.skipWaiting())
    );
});

// 啟用事件：清理舊版本的快取
self.addEventListener('activate', (event) => {
    const cacheWhitelist = [CORE_CACHE_NAME, DYNAMIC_CACHE_NAME, PRECACHE_NAME];
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheWhitelist.indexOf(cacheName) === -1) {
                        console.log('Service Worker: Deleting old cache:', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

// 攔截網路請求事件
self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // 僅處理 GET 請求
    if (request.method !== 'GET') {
        return;
    }

    // 即時公車動態 API 永遠直連網路，絕不經由 Service Worker 快取
    if (url.hostname.includes('api.potatosserver.dpdns.org') || url.pathname.startsWith('/api/')) {
        return;
    }

    // 策略1：SPA 導覽請求統一以 '/' 為 App Shell（避免 /index.html 在 Cloudflare Pages 產生 308 redirected response）
    if (request.mode === 'navigate') {
        event.respondWith(
            caches.open(CORE_CACHE_NAME).then(async (cache) => {
                const matched = await cache.match('/');
                const cachedShell = matched && !matched.redirected ? matched : null;
                const fetchPromise = fetch('/')
                    .then((networkResponse) => {
                        if (networkResponse && networkResponse.ok && !networkResponse.redirected) {
                            cache.put('/', networkResponse.clone());
                            return networkResponse;
                        }
                        return cachedShell || fetch(request);
                    })
                    .catch(() => cachedShell);

                return cachedShell || fetchPromise;
            })
        );
        return;
    }

    // 策略2：對於外部 CDN 資源，採用 "Stale-While-Revalidate" 策略
    if (
        url.hostname.includes('api.open-meteo.com') ||
        url.hostname.includes('fonts.googleapis.com') ||
        url.hostname.includes('fonts.gstatic.com') ||
        url.hostname.includes('cdn.tailwindcss.com')
    ) {
        event.respondWith(
            caches.open(DYNAMIC_CACHE_NAME).then(async (cache) => {
                const cachedResponse = await caches.match(request);
                const fetchPromise = fetch(request)
                    .then((networkResponse) => {
                        if (networkResponse && networkResponse.ok) {
                            cache.put(request, networkResponse.clone());
                        }
                        return networkResponse;
                    })
                    .catch(err => {
                        console.warn(`SW: Network fetch failed for ${request.url}.`, err);
                    });

                return cachedResponse || fetchPromise;
            })
        );
        return;
    }

    // 策略3：對於其他同源靜態資源（CSS/JS/Icons），採用 "Stale-While-Revalidate" 以便平滑更新
    event.respondWith(
        caches.open(CORE_CACHE_NAME).then(async (cache) => {
            const cachedResponse = await cache.match(request);
            const fetchPromise = fetch(request)
                .then((networkResponse) => {
                    if (networkResponse && networkResponse.ok) {
                        cache.put(request, networkResponse.clone());
                    }
                    return networkResponse;
                })
                .catch(() => cachedResponse);

            return cachedResponse || fetchPromise;
        })
    );
});
