import { API_BASE, API_ENDPOINTS, API_HEADERS } from './config.js';
import { getCurrentLang, t } from './i18n.js';

export function buildApiUrl(endpoint, params = {}) {
    const url = new URL(API_BASE + API_ENDPOINTS[endpoint]);
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
            url.searchParams.append(key, value);
        }
    });
    return url.toString();
}

export const ApiParser = {
    parseRoutes(rawData, lang = getCurrentLang()) {
        if (!Array.isArray(rawData)) return [];
        return rawData
            .map(route => ({
                ...route,
                id: route.routeid,
                seq: route.gxcode ? parseInt(route.gxcode, 10) : 999999,
                name: lang === 'en' ? route.routename_en : route.routename_zh_tw,
                description: lang === 'en' ? route.headsign_en_corrected : route.headsign_zh_tw_corrected,
                opType: route.routetype_zh_tw,
                direction: route.direction,
            }))
            .filter(route => route.id !== 0 && String(route.id) !== '3000' && String(route.id) !== '3001')
            .sort((a, b) => a.seq - b.seq);
    },

    parseEstimates(rawData) {
        if (!Array.isArray(rawData)) return [];
        const flatItems = rawData.flatMap(item => (Array.isArray(item) ? item : [item]));

        return flatItems
            .map(e => {
                if (!e || typeof e !== 'object') return null;

                let rawEtas = [];
                if (Array.isArray(e.etas)) {
                    rawEtas = e.etas;
                } else if (Array.isArray(e.estimates)) {
                    rawEtas = e.estimates;
                } else if (e.estimates && typeof e.estimates === 'string') {
                    try {
                        rawEtas = JSON.parse(e.estimates);
                    } catch {
                        try {
                            rawEtas = JSON.parse(e.estimates.replace(/'/g, '"'));
                        } catch {
                            rawEtas = [];
                        }
                    }
                }

                const parsedEstimates = (Array.isArray(rawEtas) ? rawEtas : [])
                    .map(eta => {
                        if (!eta || typeof eta !== 'object') return null;
                        const rawTime = eta.etaTime !== undefined ? eta.etaTime : eta.estimatetime;
                        const parsedTime = (rawTime !== null && rawTime !== undefined && rawTime !== 'null' && rawTime !== '')
                            ? parseInt(rawTime, 10)
                            : null;
                        if (parsedTime === null || Number.isNaN(parsedTime) || parsedTime < 0) return null;
                        return {
                            ...eta,
                            etaTime: parsedTime,
                            busId: eta.busId || eta.platenumb || null,
                        };
                    })
                    .filter(Boolean);

                const estimatetime = e.estimatetime;
                let parsedEstimateTime = null;
                if (estimatetime !== null && estimatetime !== undefined && estimatetime !== 'null' && estimatetime !== '') {
                    const n = parseInt(estimatetime, 10);
                    if (!Number.isNaN(n)) parsedEstimateTime = n;
                }

                const rawDirection = e.direction;
                const direction = (rawDirection !== null && rawDirection !== undefined && rawDirection !== '')
                    ? Number(rawDirection)
                    : 0;

                const isSuspendedVal = e.issusPended !== undefined ? e.issusPended : e.issuspended;
                const isOperationDayVal = e.isOperationDay !== undefined ? e.isOperationDay : e.isoperationday;
                const isConstructionVal = e.isConstruction !== undefined ? e.isConstruction : e.isconstruction;
                const isEventVal = e.isEvent !== undefined ? e.isEvent : e.isevent;

                return {
                    routeId: e.routeid || e.routeId || null,
                    stopId: e.stopID || e.stopid,
                    stationId: e.stationId || e.stationid || null,
                    stopName: e.stopname_Zh_Tw || e.stopname_zh_tw,
                    stopSequence: e.stopsequence,
                    platenumb: e.platenumb || e.carId || null,
                    etas: parsedEstimates,
                    comeTime: e.cometime || null,
                    nextBusTime: e.nextbustime || null,
                    direction,
                    estimateTime: parsedEstimateTime,
                    isSuspended: Number(isSuspendedVal) === 1,
                    isOperationDay: isOperationDayVal === undefined ? true : Number(isOperationDayVal) === 1,
                    isConstruction: Number(isConstructionVal) === 1,
                    isEvent: Number(isEventVal) === 1,
                    clogtype: e.clogType !== undefined ? e.clogType : e.clogtype,
                    srcUpdateTime: e.srcupdatetime || null,
                    updateTime: e.updatetime || null,
                };
            })
            .filter(e => e && e.stopId);
    },

    parseStopsAll(rawData) {
        if (!Array.isArray(rawData)) return [];
        return rawData
            .filter(s => s.stopid && s.positionlat && s.positionlon)
            .map(s => ({
                goBack: s.direction === 0 ? 1 : 2,
                orderNo: s.stopsequence,
                node: {
                    id: s.stopid,
                    name: s.stopname_zh_tw,
                    lat: parseFloat(s.positionlat),
                    lon: parseFloat(s.positionlon),
                },
                stationId: s.stationid,
                stopNameEn: s.stopname_en,
                isLowFloor: s.islowfloor === 1,
                isBike: s.isbike === 1,
                isMRT: s.ismrt === 1,
                direction: s.direction,
            }));
    },

    parseShapes(rawData) {
        if (!Array.isArray(rawData)) return [];
        return rawData
            .filter(s => s.geometry && s.geometry.trim() !== '')
            .map(s => ({
                direction: s.direction === 0 ? 1 : 2,
                geometry: s.geometry,
                routeid: s.routeid,
            }));
    },

    parseRealtime(rawData) {
        if (!Array.isArray(rawData)) return [];
        return rawData
            .filter(b => b.platenumb && b.positionlat && b.positionlon)
            .map(b => ({
                goBack: b.direction === 0 ? 1 : 2,
                node: {
                    id: b.platenumb,
                    lat: parseFloat(b.positionlat),
                    lon: parseFloat(b.positionlon),
                },
                carType: b.cartype,
                crowding: b.crowding,
                direction: b.direction,
                stopId: b.stopid,
                stopSequence: b.stopsequence,
                etaTime: b.etatime,
            }));
    },

    buildRouteData(routeId, routeName, currentDirection, estimatesRes, stopsRes, shapesRes, realtimeRes, allRoutes = []) {
        const estimates = this.parseEstimates(estimatesRes.data || []);
        const stops = this.parseStopsAll(stopsRes.data || []);
        const shapes = this.parseShapes(shapesRes.data || []);
        const buses = this.parseRealtime(realtimeRes.data || []);

        const currentEstimates = estimates.filter(e =>
            (e.direction === 0 && currentDirection === 1) || (e.direction === 1 && currentDirection === 2)
        );
        const currentStops = stops.filter(s => s.goBack === currentDirection);

        const idStr = String(routeId);
        return {
            routeId,
            routeName,
            direction: currentDirection,
            estimates: currentEstimates,
            allEstimates: estimates,
            stations: { edges: currentStops },
            allStations: { edges: stops },
            shapes: { edges: shapes },
            buses: { edges: buses },
            destination: allRoutes.find(r => String(r.id) === idStr && r.direction === 0)?.destinationstopname_zh_tw_corrected || routeName,
            departure: allRoutes.find(r => String(r.id) === idStr && r.direction === 1)?.destinationstopname_zh_tw_corrected || routeName,
        };
    },
};

export async function fetchAPI(endpoint, params = {}, customOptions = {}) {
    try {
        const mergedParams = { ...params, $top: 1000 };
        const url = buildApiUrl(endpoint, mergedParams);
        const isRealtimeEndpoint = endpoint === 'realtime' || endpoint === 'routeDetails';
        const response = await fetch(url, {
            method: 'GET',
            headers: API_HEADERS,
            ...(isRealtimeEndpoint ? { cache: 'no-store' } : {}),
            ...customOptions,
        });
        if (!response.ok) {
            throw new Error(`${t('errorTitle')} HTTP error! status: ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.error('API Fetch Error:', error);
        throw error;
    }
}

export async function fetchWithRetry(endpoint, params = {}, retries = 1, delay = 2000) {
    try {
        return await fetchAPI(endpoint, params);
    } catch (error) {
        if (retries > 0 && navigator.onLine) {
            await new Promise(resolve => setTimeout(resolve, delay));
            return await fetchWithRetry(endpoint, params, retries - 1, delay);
        }
        throw error;
    }
}

export async function fetchCustomEstimates(queries, fallbackRouteId = null) {
    const url = `${API_BASE}${API_ENDPOINTS.customEstimateTime}?extraType=All&slim=1`;
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
            },
            cache: 'no-store',
            body: JSON.stringify(queries),
        });
        if (!response.ok) {
            throw new Error(`CustomEstimateTime HTTP ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.warn('[fetchCustomEstimates] Falling back to legacy /estimated_arrivals:', error.message);
        if (fallbackRouteId !== null && fallbackRouteId !== undefined) {
            return await fetchAPI('routeDetails', {
                $filter: `routeid eq '${fallbackRouteId}'`,
            });
        }
        throw error;
    }
}

/**
 * 讀取本地快取的路線列表（若語言相符）
 */
export function getCachedRoutes(lang = getCurrentLang()) {
    try {
        const cachedRoutes = localStorage.getItem('cachedRoutes');
        const cachedRoutesLang = localStorage.getItem('cachedRoutesLang');
        if (cachedRoutes && cachedRoutesLang === lang) {
            return JSON.parse(cachedRoutes);
        }
    } catch (e) {
        console.error('Error reading cachedRoutes:', e);
    }
    return null;
}

/**
 * 從網路抓取並更新 localStorage 路線快取
 */
export async function fetchAndCacheRoutes(lang = getCurrentLang()) {
    const response = await fetchWithRetry('routes');
    const rawRoutes = response.data || response;
    if (!Array.isArray(rawRoutes) || rawRoutes.length === 0) {
        throw new Error('Failed to parse routes list');
    }
    const parsed = ApiParser.parseRoutes(rawRoutes, lang);
    try {
        localStorage.setItem('cachedRoutes', JSON.stringify(parsed));
        localStorage.setItem('cachedRoutesLang', lang);
    } catch (e) {
        console.error('Error saving routes to localStorage:', e);
    }
    return parsed;
}
