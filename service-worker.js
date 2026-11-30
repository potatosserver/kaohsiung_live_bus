// service-worker.js (v11：支援依功能拆檔之多頁架構 MPA)

const CORE_CACHE_NAME = 'kaohsiung-bus-core-v11';
const DYNAMIC_CACHE_NAME = 'kaohsiung-bus-dynamic-v11';
const PRECACHE_NAME = 'kaohsiung-bus-precache-v11';

// 核心 App 外殼與分頁資源
const CORE_ASSETS = [
    '/',
    '/index.html',
    '/pages/search.html',
    '/pages/route.html',
    '/pages/favorites.html',
    '/pages/settings.html',
    '/css/common.css',
    '/css/home.css',
    '/css/search.css',
    '/css/route.css',
    '/css/favorites.css',
    '/js/config.js',
    '/js/i18n.js',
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

    // 策略1：對於 HTML 導覽請求（多頁架構：依實際路徑快取，離線時優先回傳該頁快取）
    if (request.mode === 'navigate') {
        event.respondWith(
            (async () => {
                try {
                    const networkResponse = await fetch(request);
                    if (networkResponse && networkResponse.ok) {
                        const cache = await caches.open(CORE_CACHE_NAME);
                        cache.put(request, networkResponse.clone());
                    }
                    return networkResponse;
                } catch (error) {
                    const cache = await caches.open(CORE_CACHE_NAME);
                    return (
                        (await cache.match(request, { ignoreSearch: true })) ||
                        (await cache.match('/index.html'))
                    );
                }
            })()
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
