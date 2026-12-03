// 輕量級 SPA History Router：支援 0ms 無重載切換與瀏覽器上一頁／下一頁

let routeChangeHandler = null;

export function registerRouteHandler(handler) {
    routeChangeHandler = handler;
    if (!window._spaPopstateBound) {
        window._spaPopstateBound = true;
        window.addEventListener('popstate', () => {
            if (routeChangeHandler) {
                routeChangeHandler({ isPopstate: true });
            }
        });
    }
}

export function navigateTo(url, { replace = false, state = {} } = {}) {
    const targetUrl = new URL(url, window.location.origin);
    const nextPathWithSearch = targetUrl.pathname + targetUrl.search + targetUrl.hash;
    const currentPathWithSearch = window.location.pathname + window.location.search + window.location.hash;

    if (nextPathWithSearch !== currentPathWithSearch) {
        if (replace) {
            history.replaceState(state, '', nextPathWithSearch);
        } else {
            history.pushState(state, '', nextPathWithSearch);
        }
    }

    if (routeChangeHandler) {
        routeChangeHandler({ isPopstate: false, state });
    }
}
