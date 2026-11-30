// 集中式路徑與 API 設定
export const HOME_PAGE = '/';

export const PAGE_URLS = {
    home: HOME_PAGE,
    dynamic: '/search',
    route: '/route',
    favoriteStations: '/favorites',
    settings: '/settings',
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
 * 產生路線追蹤頁的乾淨連結
 * - 正式站（Cloudflare Pages）：/route/12（必要時附帶 ?dir=2&station=xxx）
 * - 本機靜態伺服器（localhost / 127.0.0.1）：/route/?route=12（因無 _redirects 重寫）
 */
export function getRouteUrl(routeId, options = {}) {
    const isLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    const params = new URLSearchParams();
    if (options.direction && Number(options.direction) === 2) {
        params.set('dir', '2');
    }
    if (options.stationId) {
        params.set('station', String(options.stationId));
    }

    if (isLocalhost) {
        params.set('route', String(routeId));
        return `/tracker.html?${params.toString()}`;
    }

    const qs = params.toString();
    const base = `${PAGE_URLS.route}/${encodeURIComponent(String(routeId))}`;
    return qs ? `${base}?${qs}` : base;
}
