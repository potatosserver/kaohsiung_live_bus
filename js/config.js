// 集中式路徑與 API 設定
// 正式上線時：將 beta.html 改名為 index.html，並將 HOME_PAGE 改為 '/'
export const HOME_PAGE = '/beta.html';

export const PAGE_URLS = {
    home: HOME_PAGE,
    dynamic: '/pages/search.html',
    route: '/pages/route.html',
    favoriteStations: '/pages/favorites.html',
    lrt: '/pages/lrt.html',
    settings: '/pages/settings.html',
};

export const API_BASE = 'https://api.potatosserver.dpdns.org/api';

export const API_HEADERS = {
    'Accept': 'application/json',
};

export const API_ENDPOINTS = {
    routes: '/routes',
    routeDetails: '/estimated_arrivals',
    customEstimateTime: '/custom_estimate_time',
    stops: '/stops',
    shapes: '/shapes',
    realtime: '/realtime',
    clogs: '/alerts',
};

export const SITE_ORIGIN = 'https://kaohsiung-live-bus.pages.dev';

/**
 * 產生路線追蹤頁的連結
 */
export function getRouteUrl(routeId, options = {}) {
    const params = new URLSearchParams();
    params.set('route', String(routeId));
    if (options.direction) {
        params.set('dir', String(options.direction));
    }
    if (options.stationId) {
        params.set('station', String(options.stationId));
    }
    if (options.name) {
        params.set('name', options.name);
    }
    if (options.desc) {
        params.set('desc', options.desc);
    }
    return `${PAGE_URLS.route}?${params.toString()}`;
}
