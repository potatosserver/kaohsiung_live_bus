import { PAGE_URLS, getRouteUrl } from './config.js';
import { initCommonPage, initSplashScreen, updateNavHighlight } from './ui-common.js';
import { registerRouteHandler } from './router.js';
import { activateHomePage, deactivateHomePage } from './pages/home.js';
import { activateSearchPage, deactivateSearchPage } from './pages/search.js';
import { activateRoutePage, deactivateRoutePage } from './pages/route.js';
import { activateFavoritesPage, deactivateFavoritesPage } from './pages/favorites.js';
import { activateSettingsPage, deactivateSettingsPage } from './pages/settings.js';

const PAGES = {
    home: {
        elId: 'homePage',
        navKey: 'home',
        title: '高雄市公車動態查詢器 : 一個簡單、美觀、低流量的高雄公車查詢器',
        activate: activateHomePage,
        deactivate: deactivateHomePage,
    },
    search: {
        elId: 'routeSelectionPage',
        navKey: 'dynamic',
        title: '公車路線查詢 | 高雄即時公車動態',
        activate: activateSearchPage,
        deactivate: deactivateSearchPage,
    },
    route: {
        elId: 'busTrackerPage',
        navKey: 'dynamic',
        title: '公車即時動態 | 高雄即時公車動態',
        activate: activateRoutePage,
        deactivate: deactivateRoutePage,
    },
    favorites: {
        elId: 'favoriteStationsPage',
        navKey: 'favoriteStations',
        title: '常用站牌 | 高雄即時公車動態',
        activate: activateFavoritesPage,
        deactivate: deactivateFavoritesPage,
    },
    settings: {
        elId: 'settingsPage',
        navKey: 'settings',
        title: '設定 | 高雄即時公車動態',
        activate: activateSettingsPage,
        deactivate: deactivateSettingsPage,
    },
};

let currentPageKey = null;

function resolvePageFromLocation(isInitialBoot = false) {
    const pathname = window.location.pathname;
    const urlParams = new URLSearchParams(window.location.search);
    const parts = pathname.split('/').filter(Boolean);
    const first = (parts[0] || '').toLowerCase();

    // 向下相容舊版 ?route=xxx
    const legacyRoute = urlParams.get('route');
    if (legacyRoute && first !== 'route' && first !== 'route.html') {
        const cleanUrl = getRouteUrl(legacyRoute, {
            direction: urlParams.get('dir') || undefined,
            stationId: urlParams.get('station') || undefined,
        });
        history.replaceState({}, '', cleanUrl);
        return 'route';
    }

    // 向下相容舊版 ?page=xxx
    const legacyPage = urlParams.get('page');
    if (legacyPage && PAGE_URLS[legacyPage] && legacyPage !== 'home') {
        history.replaceState({}, '', PAGE_URLS[legacyPage]);
        return legacyPage === 'dynamic' ? 'search' : legacyPage === 'favoriteStations' ? 'favorites' : legacyPage;
    }

    if (first === 'search') return 'search';
    if (first === 'favorites') return 'favorites';
    if (first === 'settings') return 'settings';
    if (first === 'route' || first === 'route.html') {
        // 正規化 /route/<id> 為 /route?id=<id>
        if (first === 'route' && parts[1] && parts[1] !== 'index.html' && !urlParams.get('id')) {
            const cleanUrl = getRouteUrl(decodeURIComponent(parts[1]), {
                direction: urlParams.get('dir') || undefined,
                stationId: urlParams.get('station') || undefined,
            });
            history.replaceState({}, '', cleanUrl);
        }
        return 'route';
    }

    // 根路徑 '/'：僅在首次啟動且非手動點「首頁」時套用 defaultStartPage
    if (isInitialBoot) {
        const isManualNav = sessionStorage.getItem('manualHomeNav') === 'true' || urlParams.get('stay') === '1';
        if (isManualNav) {
            sessionStorage.removeItem('manualHomeNav');
            return 'home';
        }
        const defaultStartPage = localStorage.getItem('defaultStartPage') || 'home';
        if (defaultStartPage === 'dynamic') {
            history.replaceState({}, '', PAGE_URLS.dynamic);
            return 'search';
        }
        if (defaultStartPage === 'favoriteStations') {
            history.replaceState({}, '', PAGE_URLS.favoriteStations);
            return 'favorites';
        }
    }

    return 'home';
}

function switchPage(pageKey, navState = {}) {
    const target = PAGES[pageKey] || PAGES.home;

    if (currentPageKey && currentPageKey !== pageKey && PAGES[currentPageKey]) {
        PAGES[currentPageKey].deactivate();
        const prevEl = document.getElementById(PAGES[currentPageKey].elId);
        if (prevEl) prevEl.classList.remove('active');
    }

    const nextEl = document.getElementById(target.elId);
    if (nextEl) nextEl.classList.add('active');

    currentPageKey = pageKey;
    updateNavHighlight(target.navKey);

    if (pageKey !== 'route') {
        const titleEl = document.getElementById('pageTitle');
        if (titleEl) titleEl.textContent = target.title;
        document.title = target.title;
    }

    window.scrollTo(0, 0);
    return target.activate(navState);
}

document.addEventListener('DOMContentLoaded', () => {
    const initialPage = resolvePageFromLocation(true);
    initCommonPage(PAGES[initialPage].navKey);

    registerRouteHandler(({ state = {} } = {}) => {
        const nextPage = resolvePageFromLocation(false);
        switchPage(nextPage, state);
    });

    const initialPromise = Promise.resolve(switchPage(initialPage));

    if (initialPage === 'home') {
        initSplashScreen(initialPromise);
    } else {
        const splash = document.getElementById('splashScreen');
        if (splash) splash.style.display = 'none';
    }
});
