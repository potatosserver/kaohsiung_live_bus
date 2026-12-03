import { PAGE_URLS, SITE_ORIGIN } from '../config.js';
import { navigateTo } from '../router.js';
import { getCurrentLang, t } from '../i18n.js';
import {
    ApiParser,
    fetchAPI,
    fetchAndCacheRoutes,
    fetchCustomEstimates,
    getCachedRoutes,
} from '../api.js';
import {
    addFavorite,
    getFavoriteData,
    isFavorite,
    loadFavorites,
    removeFavorite,
    saveFavorites,
} from '../favorites-store.js';
import {
    checkMarqueeOverflow,
    customPrompt,
    initCommonPage,
    scheduleMarqueeCheck,
    showToast,
} from '../ui-common.js';

let allRoutes = [];
let currentRouteId = null;
let currentRouteName = '';
let currentRouteDesc = '';
let currentDirection = 1;
let currentRouteData = null;
let isAnimatingDirection = false;
let isLoadingBusData = false;
let updateInterval = 20;
let infoCyclerInterval = null;
let currentStationContext = null;
let favoriteButtonHideTimeout = null;

let map = null;
let goLayerGroup;
let backLayerGroup;
let goBusLayerGroup;
let backBusLayerGroup;
let isFirstMapLoad = true;
let busMarkers = {};

let busTrackerPage;
let trackerLoading;
let routeTitle;
let routeDescription;
let stationListGo;
let stationListBack;
let stationListGoContent;
let stationListBackContent;
let goDirectionButton;
let backDirectionButton;
let updateCountdownButton;
let favoriteActionButton;
let favoriteActionIcon;
let favoriteActionText;
let selectGroupModal;
let selectGroupModalBody;
let closeSelectGroupModal;

let countdownTimer;

function parseRouteParams() {
    const urlParams = new URLSearchParams(window.location.search);
    const pathParts = window.location.pathname.split('/').filter(Boolean);

    let routeId = urlParams.get('route') || urlParams.get('id');
    if (!routeId && pathParts[0] === 'route' && pathParts[1] && pathParts[1] !== 'index.html') {
        routeId = decodeURIComponent(pathParts[1]);
    }

    const dirParam = parseInt(urlParams.get('dir'), 10);
    const direction = dirParam === 2 ? 2 : 1;
    const stationId = urlParams.get('station') || null;
    const name = urlParams.get('name') || '';
    const desc = urlParams.get('desc') || '';

    return { routeId, direction, stationId, name, desc };
}

function updateSEO(routeName, routeDesc) {
    const titleEl = document.getElementById('pageTitle');
    const metaDescEl = document.getElementById('metaDescription');
    if (routeName) {
        const title = `${routeName} - 到站時間與路線圖 | 高雄即時公車動態`;
        const description = `${routeName} 公車：${routeDesc || ''}。提供高雄市公車 ${routeName} 號即時動態、站點資訊、首末班車與地圖查詢。`;
        if (titleEl) titleEl.textContent = title;
        if (metaDescEl) metaDescEl.setAttribute('content', description);

        let canonical = document.querySelector('link[rel="canonical"]');
        if (!canonical) {
            canonical = document.createElement('link');
            canonical.setAttribute('rel', 'canonical');
            document.head.appendChild(canonical);
        }
        canonical.setAttribute('href', `${SITE_ORIGIN}/route/${currentRouteId}`);
    }
}

function updateTrackerLayout() {
    const mapEnabled = localStorage.getItem('mapDisplayEnabled') !== 'false';
    if (mapEnabled) {
        busTrackerPage.classList.remove('map-hidden');
    } else {
        busTrackerPage.classList.add('map-hidden');
    }
    if (map) {
        setTimeout(() => map.invalidateSize(), 50);
    }
}

function startInfoCycler() {
    if (infoCyclerInterval) clearInterval(infoCyclerInterval);
    infoCyclerInterval = setInterval(() => {
        document.querySelectorAll('.info-cycler').forEach(cycler => {
            const items = Array.from(cycler.querySelectorAll('.cycler-item')).filter(
                it => it.style.display !== 'none'
            );
            if (items.length < 2) return;
            const currentIndex = items.findIndex(item => item.classList.contains('active'));
            if (currentIndex !== -1) {
                items[currentIndex].classList.remove('active');
                const nextIndex = (currentIndex + 1) % items.length;
                items[nextIndex].classList.add('active');
            }
        });
    }, 4000);
}

/* Favorite action floating button & Select Group Modal */
function hideFavoriteButton() {
    clearTimeout(favoriteButtonHideTimeout);
    favoriteActionButton.classList.remove('show');
    favoriteActionButton.addEventListener(
        'transitionend',
        () => {
            favoriteActionButton.classList.add('hidden');
        },
        { once: true }
    );
}

function showFavoriteButton(stationData, clientX, clientY) {
    clearTimeout(favoriteButtonHideTimeout);
    currentStationContext = stationData;
    const isCurrentlyFavorite = isFavorite(stationData.routeId, stationData.stationId, stationData.direction);
    if (isCurrentlyFavorite) {
        favoriteActionIcon.textContent = 'favorite';
        favoriteActionText.textContent = t('removeFavorite');
    } else {
        favoriteActionIcon.textContent = 'favorite_border';
        favoriteActionText.textContent = t('addFavorite');
    }

    favoriteActionButton.classList.remove('hidden');
    favoriteActionButton.classList.add('show');
    const buttonWidth = favoriteActionButton.offsetWidth;
    const buttonHeight = favoriteActionButton.offsetHeight;
    let left = clientX;
    let top = clientY;
    if (left + buttonWidth > window.innerWidth - 10) left = window.innerWidth - buttonWidth - 10;
    if (top + buttonHeight > window.innerHeight - 10) top = window.innerHeight - buttonHeight - 10;
    if (left < 10) left = 10;
    if (top < 10) top = 10;
    favoriteActionButton.style.left = `${left}px`;
    favoriteActionButton.style.top = `${top}px`;
    favoriteButtonHideTimeout = setTimeout(() => hideFavoriteButton(), 4000);
}

function showSelectGroupModal(stationData) {
    const favoriteData = getFavoriteData();
    currentStationContext = stationData;
    selectGroupModalBody.innerHTML = '';

    favoriteData.groups.forEach(group => {
        const btn = document.createElement('button');
        btn.className = 'w-full text-left py-3 px-4 bg-slate-100 dark:bg-slate-700 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-600';
        btn.textContent = group.name;
        btn.addEventListener('click', () => {
            addFavorite(stationData, group.id);
            selectGroupModal.classList.remove('show');
            showToast(`${t('addedToGroup')} "${group.name}"`, 'info');
            loadBusData(currentRouteId, false);
        });
        selectGroupModalBody.appendChild(btn);
    });

    const hr = document.createElement('hr');
    hr.className = 'my-2 border-slate-200 dark:border-slate-600';
    selectGroupModalBody.appendChild(hr);

    const addNewGroupBtnInModal = document.createElement('button');
    addNewGroupBtnInModal.className =
        'w-full flex items-center justify-center text-left py-3 px-4 bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 rounded-lg hover:bg-blue-200 dark:hover:bg-blue-800 font-medium';
    addNewGroupBtnInModal.innerHTML = `<span class="material-icons-outlined mr-2">add</span> ${t('addNewGroup')}`;

    addNewGroupBtnInModal.addEventListener('click', async () => {
        selectGroupModal.classList.remove('show');
        await new Promise(resolve => setTimeout(resolve, 50));

        const name = await customPrompt(t('addNewGroup'), t('enterNewGroupName'));
        if (name && name.trim()) {
            const newGroupName = name.trim();
            if (favoriteData.groups.some(g => g.name.toLowerCase() === newGroupName.toLowerCase())) {
                showToast(t('groupNameExists'), 'warning');
                return;
            }
            const newGroup = { id: Date.now().toString(), name: newGroupName, isDefault: false };
            favoriteData.groups.push(newGroup);
            saveFavorites();
            addFavorite(stationData, newGroup.id);
            showToast(`${t('addedToGroup')} "${newGroupName}"`, 'info');
            loadBusData(currentRouteId, false);
        }
    });

    selectGroupModalBody.appendChild(addNewGroupBtnInModal);
    selectGroupModal.classList.add('show');
}

/* Map Helpers */
function findClosestPointOnPolyline(point, polyline) {
    let minDistanceSquared = Infinity;
    let closestPoint = null;
    if (!map || !polyline || polyline.length < 2) return L.latLng(point);

    const pointProjected = map.project(point);
    for (let i = 0; i < polyline.length - 1; i++) {
        const p1Projected = map.project(L.latLng(polyline[i]));
        const p2Projected = map.project(L.latLng(polyline[i + 1]));
        const segmentLengthSquared = p1Projected.distanceTo(p2Projected) ** 2;
        if (segmentLengthSquared === 0) continue;

        const tVal =
            ((pointProjected.x - p1Projected.x) * (p2Projected.x - p1Projected.x) +
                (pointProjected.y - p1Projected.y) * (p2Projected.y - p1Projected.y)) /
            segmentLengthSquared;

        let projectedSegmentPoint;
        if (tVal < 0) projectedSegmentPoint = p1Projected;
        else if (tVal > 1) projectedSegmentPoint = p2Projected;
        else {
            projectedSegmentPoint = L.point(
                p1Projected.x + tVal * (p2Projected.x - p1Projected.x),
                p1Projected.y + tVal * (p2Projected.y - p1Projected.y)
            );
        }

        const distanceSquared = pointProjected.distanceTo(projectedSegmentPoint) ** 2;
        if (distanceSquared < minDistanceSquared) {
            minDistanceSquared = distanceSquared;
            closestPoint = projectedSegmentPoint;
        }
    }
    return closestPoint ? map.unproject(closestPoint) : L.latLng(point);
}

function parseWKTLineString(wkt) {
    if (!wkt || typeof wkt !== 'string') return [];
    const match = wkt.match(/LINESTRING\s*\(([^)]+)\)/i);
    if (!match) return [];
    return match[1]
        .split(',')
        .map(c => {
            const parts = c.trim().split(/\s+/);
            if (parts.length < 2) return null;
            const [lon, lat] = parts.map(parseFloat);
            if (isNaN(lat) || isNaN(lon)) return null;
            return [lat, lon];
        })
        .filter(Boolean);
}

function createBusIcon(direction) {
    const className = `bus-icon ${direction === 'go' ? 'go-bus' : 'back-bus'}`;
    return L.divIcon({
        className,
        html: `<span class="material-icons-outlined">directions_bus</span>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
    });
}

function createStationIcon(number, direction) {
    return L.divIcon({
        className: `station-number-icon ${direction === 'go' ? 'go-station' : 'back-station'}`,
        html: `<span>${number}</span>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
    });
}

function formatEtas(etas) {
    if (!etas || etas.length === 0) return `<div class="no-data">${t('noData')}</div>`;
    return (
        '<div class="eta-container">' +
        etas
            .map(eta => {
                let timeText;
                let className = 'eta-tag';
                if (eta.etaTime <= 1) {
                    timeText = t('approaching');
                    className += ' eta-approaching';
                } else if (eta.etaTime <= 3) {
                    timeText = t('arrivingSoon');
                    className += ' eta-soon';
                } else {
                    timeText = `${eta.etaTime} ${t('minutes')}`;
                }
                return `<span class="${className}"><span class="bus-id">${eta.busId || ''}</span> ${timeText}</span>`;
            })
            .join('') +
        '</div>'
    );
}

function createPopupContent(stop, etas) {
    return `<div class="popup-header">${stop.node.name}</div><div class="popup-info"><strong>${t('mapStopOrder')}</strong> ${stop.orderNo}</div><div class="popup-info"><strong>${t('mapRealTimeStatus')}</strong></div>${formatEtas(etas)}`;
}

function drawRouteOnMapFromWKT(wktLinestring, stops, direction) {
    if (!wktLinestring || stops.length === 0 || !map) return;
    const layerGroup = direction === 'go' ? goLayerGroup : backLayerGroup;
    const decodedPath = parseWKTLineString(wktLinestring);
    if (!decodedPath || decodedPath.length === 0) return;

    L.polyline(decodedPath, {
        color: direction === 'go' ? 'var(--go-color)' : 'var(--back-color)',
        weight: 6,
        opacity: 0.7,
        pane: 'routePane',
    }).addTo(layerGroup);

    stops.forEach(stop => {
        const originalLatLng = L.latLng(stop.node.lat, stop.node.lon);
        const projectedLatLng = findClosestPointOnPolyline(originalLatLng, decodedPath);
        const icon = createStationIcon(stop.orderNo, direction);
        const marker = L.marker(projectedLatLng, { icon, pane: 'stationPane' }).addTo(layerGroup);
        const estimate = currentRouteData.allEstimates?.find(
            e => String(e.stopId) === String(stop.node.id) && ((e.direction === 0 && direction === 'go') || (e.direction === 1 && direction === 'back'))
        );
        marker.bindPopup(createPopupContent(stop, estimate ? estimate.etas : []));
    });
}

function updateBusMarkers(buses) {
    if (!map) return;
    const normalizedBuses = buses
        .map(bus => ({
            node: {
                id: bus.node?.id || bus.platenumb,
                lat: parseFloat(bus.node?.lat ?? bus.positionlat),
                lon: parseFloat(bus.node?.lon ?? bus.positionlon),
            },
            goBack: bus.goBack || (bus.direction === 0 ? 1 : 2),
        }))
        .filter(b => b.node.id && !isNaN(b.node.lat) && !isNaN(b.node.lon));

    const newBusIds = new Set(normalizedBuses.map(bus => String(bus.node.id)));

    normalizedBuses.forEach(bus => {
        const busId = String(bus.node.id);
        const latLng = [bus.node.lat, bus.node.lon];
        const busDir = bus.goBack === 1 ? 'go' : 'back';
        const targetLayerGroup = busDir === 'go' ? goBusLayerGroup : backBusLayerGroup;

        if (busMarkers[busId]) {
            const marker = busMarkers[busId];
            const oldDirection = marker.options.direction;
            if (oldDirection !== busDir) {
                (oldDirection === 'go' ? goBusLayerGroup : backBusLayerGroup).removeLayer(marker);
                marker.remove();
                delete busMarkers[busId];
            }
        }

        if (busMarkers[busId]) {
            busMarkers[busId].setLatLng(latLng);
        } else {
            const icon = createBusIcon(busDir);
            busMarkers[busId] = L.marker(latLng, { icon, direction: busDir, pane: 'busPane' })
                .bindPopup(`<b>${t('mapBusPlate')} ${busId}</b>`)
                .addTo(targetLayerGroup);
        }
    });

    for (const busId in busMarkers) {
        if (!newBusIds.has(busId)) {
            const marker = busMarkers[busId];
            goBusLayerGroup.removeLayer(marker);
            backBusLayerGroup.removeLayer(marker);
            marker.remove();
            delete busMarkers[busId];
        }
    }
}

function renderMap(routeData) {
    if (!map) return;
    goLayerGroup.clearLayers();
    backLayerGroup.clearLayers();

    const goStops = [];
    const backStops = [];
    (routeData.allStations?.edges || routeData.stations?.edges || []).forEach(edge => {
        if (edge.node.lat && edge.node.lon) {
            if (edge.goBack === 1) goStops.push(edge);
            else if (edge.goBack === 2) backStops.push(edge);
        }
    });
    goStops.sort((a, b) => a.orderNo - b.orderNo);
    backStops.sort((a, b) => a.orderNo - b.orderNo);

    const goShape = routeData.shapes.edges.find(s => s.direction === 1);
    const backShape = routeData.shapes.edges.find(s => s.direction === 2);

    if (goShape) drawRouteOnMapFromWKT(goShape.geometry, goStops, 'go');
    if (backShape) drawRouteOnMapFromWKT(backShape.geometry, backStops, 'back');
    updateBusMarkers(routeData.buses.edges);

    if (isFirstMapLoad) {
        if (currentDirection === 2 && backStops.length > 0) {
            map.setView([backStops[0].node.lat, backStops[0].node.lon], 16);
        } else if (goStops.length > 0) {
            map.setView([goStops[0].node.lat, goStops[0].node.lon], 16);
        } else if (backStops.length > 0) {
            map.setView([backStops[0].node.lat, backStops[0].node.lon], 16);
        }
        isFirstMapLoad = false;
    }
}

/* Station List & Direction Rendering */
function getStatusInfo(estimate, isOffline = false) {
    let timeDisplay;
    let pillBgColorClass;
    let busId = null;

    if (isOffline) {
        timeDisplay = t('offlineStatus');
        pillBgColorClass = 'bg-slate-200';
    } else {
        timeDisplay = t('lastBusDeparted');
        pillBgColorClass = 'bg-slate-200';

        if (estimate && (estimate.isSuspended || !estimate.isOperationDay)) {
            timeDisplay = '停駛';
            pillBgColorClass = 'bg-red-200 text-red-800';
        } else if (estimate && estimate.isConstruction) {
            timeDisplay = '施工中';
            pillBgColorClass = 'bg-orange-200 text-orange-800';
        } else if (
            estimate &&
            estimate.etas &&
            estimate.etas.length > 0 &&
            estimate.etas[0].etaTime !== null &&
            estimate.etas[0].etaTime !== undefined &&
            estimate.etas[0].etaTime >= 0
        ) {
            const closestEta = estimate.etas[0];
            busId = closestEta.busId;
            if (closestEta.etaTime <= 1) {
                timeDisplay = t('approaching');
                pillBgColorClass = 'bg-red-200 text-red-800';
            } else if (closestEta.etaTime <= 3) {
                timeDisplay = t('arrivingSoon');
                pillBgColorClass = 'bg-green-200 text-green-800';
            } else {
                timeDisplay = `${closestEta.etaTime} ${t('minutes')}`;
                pillBgColorClass = 'bg-blue-200 text-blue-800';
            }
        } else if (estimate && estimate.estimateTime !== undefined && estimate.estimateTime !== null && estimate.estimateTime >= 0) {
            const etaTime = estimate.estimateTime;
            busId = estimate.platenumb || null;
            if (etaTime <= 1) {
                timeDisplay = t('approaching');
                pillBgColorClass = 'bg-red-200 text-red-800';
            } else if (etaTime <= 3) {
                timeDisplay = t('arrivingSoon');
                pillBgColorClass = 'bg-green-200 text-green-800';
            } else {
                timeDisplay = `${etaTime} ${t('minutes')}`;
                pillBgColorClass = 'bg-blue-200 text-blue-800';
            }
        } else if (estimate && estimate.comeTime) {
            timeDisplay = estimate.comeTime;
            pillBgColorClass = 'bg-slate-200 text-slate-600';
        } else if (estimate && estimate.nextBusTime) {
            timeDisplay = estimate.nextBusTime;
            pillBgColorClass = 'bg-slate-200 text-slate-600';
        } else if (estimate && estimate.isEvent) {
            timeDisplay = '活動影響';
            pillBgColorClass = 'bg-purple-200 text-purple-800';
        }
    }
    return { timeDisplay, pillBgColorClass, busId };
}

function createCardHtml(stationData, direction, isFav) {
    const iconHtml = isFav
        ? '<span class="material-icons-outlined text-red-500">favorite</span>'
        : `<div class="station-dot ${direction === 1 ? 'go-station' : 'back-station'}"></div>`;

    return `
        <div class="station-icon-container">${iconHtml}</div>
        <div class="station-content">
            <div class="table table-fixed w-full">
                <div class="table-cell w-[6.5rem] align-middle">
                    <div class="info-cycler">
                        <div class="time-item cycler-item time-pill active">
                            <div class="marquee-container w-full text-center">
                                <div class="marquee-text"><span data-original-text=""></span></div>
                            </div>
                        </div>
                        <div class="plate-item cycler-item time-pill bg-yellow-200 text-yellow-800" style="display: none;">
                            <span class="material-icons-outlined !text-sm mr-1">directions_bus</span>
                            <span class="plate-number font-semibold whitespace-nowrap"></span>
                        </div>
                    </div>
                </div>
                <div class="table-cell pl-3 align-middle">
                    <div class="marquee-container">
                        <div class="marquee-text">
                            <p class="station-name text-base font-medium text-slate-800" data-original-text="${stationData.node.name}">${stationData.node.name}</p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function bindStationCardEvents(card, station, direction) {
    card.addEventListener('click', () => {
        if (station.lat && station.lon && map) map.flyTo([station.lat, station.lon], 17);
    });

    card.addEventListener('contextmenu', e => {
        e.preventDefault();
        const stationContextData = {
            routeId: parseInt(currentRouteId, 10),
            routeName: currentRouteName,
            stationId: station.id,
            stationName: station.name,
            direction,
            destination: direction === 1 ? currentRouteData.destination : currentRouteData.departure,
        };
        showFavoriteButton(stationContextData, e.clientX, e.clientY);
    });

    let touchStartPos;
    let longPressTimer;
    card.addEventListener(
        'touchstart',
        e => {
            if (e.touches.length === 1) {
                touchStartPos = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                longPressTimer = setTimeout(() => {
                    const stationContextData = {
                        routeId: parseInt(currentRouteId, 10),
                        routeName: currentRouteName,
                        stationId: station.id,
                        stationName: station.name,
                        direction,
                        destination: direction === 1 ? currentRouteData.destination : currentRouteData.departure,
                    };
                    showFavoriteButton(stationContextData, e.touches[0].clientX, e.touches[0].clientY);
                    longPressTimer = null;
                }, 700);
            }
        },
        { passive: true }
    );
    card.addEventListener('touchmove', e => {
        if (!longPressTimer || !e.touches[0] || !touchStartPos) return;
        const deltaX = Math.abs(e.touches[0].clientX - touchStartPos.x);
        const deltaY = Math.abs(e.touches[0].clientY - touchStartPos.y);
        if (deltaX > 10 || deltaY > 10) clearTimeout(longPressTimer);
    });
    card.addEventListener('touchend', () => clearTimeout(longPressTimer));
    card.addEventListener('touchcancel', () => clearTimeout(longPressTimer));
}

function renderOrUpdateEstimateTimes(data, direction, targetElement, isOffline = false) {
    const stationsList = data?.allStations?.edges || data?.stations?.edges || [];
    const estimatesList = data?.allEstimates || data?.estimates || [];

    const filteredStations = stationsList
        .filter(edge => edge.goBack === direction)
        .sort((a, b) => a.orderNo - b.orderNo);

    if (filteredStations.length === 0) {
        targetElement.innerHTML = `<p class="text-center py-4 text-slate-500 text-sm">${t('noBusDataForDirection')}</p>`;
        return;
    }

    const estimatesMap = new Map(
        estimatesList
            .filter(e => e.stopSequence && ((e.direction === 0 && direction === 1) || (e.direction === 1 && direction === 2)))
            .map(e => [e.stopId, e])
    );

    const nearestStopForBus = new Map();
    if (!isOffline) {
        estimatesList.forEach(e => {
            const eDirection = e.direction === 0 ? 1 : 2;
            if (eDirection !== direction) return;
            let busId = null;
            let etaTime = null;
            if (e.etas && e.etas.length > 0 && e.etas[0].busId) {
                busId = e.etas[0].busId;
                etaTime = e.etas[0].etaTime;
            } else if (e.platenumb && e.estimateTime !== null && e.estimateTime !== undefined && e.estimateTime >= 0) {
                busId = e.platenumb;
                etaTime = e.estimateTime;
            }
            if (busId && etaTime !== null && etaTime !== undefined && etaTime >= 0) {
                const existing = nearestStopForBus.get(busId);
                if (!existing || etaTime < existing.etaTime || (etaTime === existing.etaTime && e.stopSequence < existing.stopSequence)) {
                    nearestStopForBus.set(busId, { stationId: e.stopId, etaTime, stopSequence: e.stopSequence, busId });
                }
            }
        });
    }
    const plateVisibleStations = new Map(Array.from(nearestStopForBus.values()).map(v => [v.stationId, v.busId]));

    filteredStations.forEach(stationData => {
        const station = stationData.node;
        let card = targetElement.querySelector(`.bus-card[data-station-id="${station.id}"]`);

        if (!card) {
            const isCurrentlyFavorite = isFavorite(currentRouteId, station.id, direction);
            const cardHtml = createCardHtml(stationData, direction, isCurrentlyFavorite);
            targetElement.insertAdjacentHTML(
                'beforeend',
                `<div class="station-item bus-card cursor-pointer" data-station-id="${station.id}">${cardHtml}</div>`
            );
            card = targetElement.lastElementChild;
            bindStationCardEvents(card, station, direction);
            scheduleMarqueeCheck(card.querySelector('.station-name'));
        }

        const estimate = estimatesMap.get(station.id);
        const { timeDisplay, pillBgColorClass } = getStatusInfo(estimate, isOffline);

        const timeItem = card.querySelector('.time-item');
        const timeSpan = timeItem.querySelector('span');
        const plateItem = card.querySelector('.plate-item');
        const plateNumber = card.querySelector('.plate-number');
        const iconContainer = card.querySelector('.station-icon-container');

        const isCurrentlyFavorite = isFavorite(currentRouteId, station.id, direction);
        const expectedIconHtml = isCurrentlyFavorite
            ? '<span class="material-icons-outlined text-red-500">favorite</span>'
            : `<div class="station-dot ${direction === 1 ? 'go-station' : 'back-station'}"></div>`;
        if (iconContainer.innerHTML.trim() !== expectedIconHtml.trim()) {
            iconContainer.innerHTML = expectedIconHtml;
        }

        if (timeSpan.dataset.originalText !== timeDisplay) {
            timeSpan.textContent = timeDisplay;
            timeSpan.dataset.originalText = timeDisplay;
            scheduleMarqueeCheck(timeSpan);
        }
        const activeClass = timeItem.classList.contains('active') ? 'active' : '';
        timeItem.className = `time-item cycler-item time-pill ${activeClass} ${pillBgColorClass}`;

        if (plateVisibleStations.has(station.id)) {
            const plateNum = plateVisibleStations.get(station.id);
            if (plateNumber.textContent !== plateNum) {
                plateNumber.textContent = plateNum;
            }
            plateItem.style.display = 'flex';
        } else {
            plateItem.style.display = 'none';
            if (plateItem.classList.contains('active')) {
                plateItem.classList.remove('active');
                timeItem.classList.add('active');
            }
        }
    });
}

function renderAllDirections(data, isInitialLoad, isOffline = false) {
    if (isInitialLoad) {
        stationListGoContent.innerHTML = '';
        stationListBackContent.innerHTML = '';
    }
    renderOrUpdateEstimateTimes(data, 1, stationListGoContent, isOffline);
    renderOrUpdateEstimateTimes(data, 2, stationListBackContent, isOffline);
}

function updateDirectionButtons() {
    if (!currentRouteData) {
        if (goDirectionButton?.parentElement) goDirectionButton.parentElement.style.display = 'none';
        return;
    }
    if (goDirectionButton?.parentElement) goDirectionButton.parentElement.style.display = 'flex';

    const goStaticText = goDirectionButton.querySelector('.static-text');
    const goMarqueeContainer = goDirectionButton.querySelector('.marquee-container');
    const goMarqueeText = goDirectionButton.querySelector('.marquee-text');
    const backStaticText = backDirectionButton.querySelector('.static-text');
    const backMarqueeContainer = backDirectionButton.querySelector('.marquee-container');
    const backMarqueeText = backDirectionButton.querySelector('.marquee-text');

    goStaticText.textContent = `${t('goDirection')} `;
    backStaticText.textContent = `${t('backDirection')} `;

    checkMarqueeOverflow(goMarqueeContainer, goMarqueeText, currentRouteData.destination);
    checkMarqueeOverflow(backMarqueeContainer, backMarqueeText, currentRouteData.departure);

    if (currentDirection === 1) {
        goDirectionButton.classList.add('bg-blue-500', 'text-white');
        goDirectionButton.classList.remove('bg-transparent', 'text-blue-500');
        backDirectionButton.classList.add('bg-transparent', 'text-blue-500');
        backDirectionButton.classList.remove('bg-blue-500', 'text-white');
        if (map) {
            goLayerGroup?.addTo(map);
            backLayerGroup?.removeFrom(map);
            goBusLayerGroup?.addTo(map);
            backBusLayerGroup?.removeFrom(map);
        }
    } else {
        backDirectionButton.classList.add('bg-blue-500', 'text-white');
        backDirectionButton.classList.remove('bg-transparent', 'text-blue-500');
        goDirectionButton.classList.add('bg-transparent', 'text-blue-500');
        goDirectionButton.classList.remove('bg-blue-500', 'text-white');
        if (map) {
            backLayerGroup?.addTo(map);
            goLayerGroup?.removeFrom(map);
            backBusLayerGroup?.addTo(map);
            goBusLayerGroup?.removeFrom(map);
        }
    }
}

function handleDirectionToggle(newDirection) {
    if (newDirection === currentDirection || !currentRouteData || isAnimatingDirection) return;
    isAnimatingDirection = true;

    const outgoingList = currentDirection === 1 ? stationListGo : stationListBack;
    const incomingList = newDirection === 1 ? stationListGo : stationListBack;
    const slideOutClass = newDirection > currentDirection ? 'slide-out-left' : 'slide-out-right';
    const slideInClass = newDirection > currentDirection ? 'slide-in-from-right' : 'slide-in-from-left';

    incomingList.classList.remove('hidden');
    outgoingList.classList.add(slideOutClass);
    incomingList.classList.add(slideInClass);

    currentDirection = newDirection;
    updateDirectionButtons();

    const targetContent = newDirection === 1 ? stationListGoContent : stationListBackContent;
    renderOrUpdateEstimateTimes(currentRouteData, newDirection, targetContent);
    renderMap(currentRouteData);

    setTimeout(() => {
        outgoingList.classList.add('hidden');
        outgoingList.classList.remove(slideOutClass);
        incomingList.classList.remove(slideInClass);

        incomingList.querySelectorAll('.station-name').forEach(el => scheduleMarqueeCheck(el));
        incomingList.querySelectorAll('.time-item span[data-original-text]').forEach(el => scheduleMarqueeCheck(el));

        isAnimatingDirection = false;
    }, 310);
}

function renderOfflineUncachedState() {
    trackerLoading.style.display = 'none';
    stationListGoContent.innerHTML = '';
    stationListBackContent.innerHTML = '';
    goDirectionButton.parentElement.style.display = 'none';
    const offlineNotice = document.getElementById('offlineNotice');
    offlineNotice.textContent = t('networkErrorOfflineView');
    offlineNotice.classList.remove('hidden');
}

async function loadBusData(routeId, isInitialLoad = false, scrollToStationId = null) {
    if (isLoadingBusData) return;
    isLoadingBusData = true;

    if (isInitialLoad) {
        isFirstMapLoad = true;
        trackerLoading.style.display = 'flex';
        stationListGo.classList.toggle('hidden', currentDirection !== 1);
        stationListBack.classList.toggle('hidden', currentDirection === 1);
        stationListGoContent.innerHTML = '';
        stationListBackContent.innerHTML = '';
        document.getElementById('offlineNotice').classList.add('hidden');
        if (map) {
            goLayerGroup.clearLayers();
            backLayerGroup.clearLayers();
            goBusLayerGroup.clearLayers();
            backBusLayerGroup.clearLayers();
            busMarkers = {};
        }
    }
    updateCountdownButton.disabled = true;

    try {
        // Official iBus+ CustomEstimateTime backend only computes fresh real-time etas
        // for the first item in the POST array (subsequent items return stale cache with etas: []).
        // Always query direction 0 and direction 1 as separate single-item requests in parallel.
        const [estimatesDir0Res, estimatesDir1Res, stopsRes, shapesRes, realtimeRes] = await Promise.all([
            fetchCustomEstimates([{ id: String(routeId), direction: 0 }], routeId),
            fetchCustomEstimates([{ id: String(routeId), direction: 1 }], routeId),
            fetchAPI('stops', { $filter: `routeid eq '${routeId}'` }),
            fetchAPI('shapes', { $filter: `routeid eq '${routeId}'` }),
            fetchAPI('realtime', { $filter: `routeid eq '${routeId}'` }),
        ]);
        const estimatesRes = {
            data: [
                ...(Array.isArray(estimatesDir0Res?.data) ? estimatesDir0Res.data : []),
                ...(Array.isArray(estimatesDir1Res?.data) ? estimatesDir1Res.data : []),
            ],
        };

        const matchedRoute = allRoutes.find(r => String(r.id) === String(routeId));
        const resolvedName = currentRouteName || matchedRoute?.name || String(routeId);
        currentRouteName = resolvedName;
        if (!currentRouteDesc && matchedRoute?.description) {
            currentRouteDesc = matchedRoute.description;
        }
        routeTitle.textContent = currentRouteName;
        routeDescription.textContent = currentRouteDesc;
        updateSEO(currentRouteName, currentRouteDesc);

        currentRouteData = ApiParser.buildRouteData(
            routeId,
            resolvedName,
            currentDirection,
            estimatesRes,
            stopsRes,
            shapesRes,
            realtimeRes,
            allRoutes
        );

        if (scrollToStationId && currentRouteData.allStations) {
            const targetEdge = currentRouteData.allStations.edges.find(
                edge => String(edge.node.id) === String(scrollToStationId) && edge.goBack === currentDirection
            ) || currentRouteData.allStations.edges.find(edge => String(edge.node.id) === String(scrollToStationId));

            if (targetEdge && targetEdge.goBack !== currentDirection) {
                currentDirection = targetEdge.goBack;
                stationListGo.classList.toggle('hidden', currentDirection !== 1);
                stationListBack.classList.toggle('hidden', currentDirection === 1);
            }
        }

        try {
            const cachedDetails = JSON.parse(localStorage.getItem('cachedRouteDetails') || '{}');
            cachedDetails[routeId] = currentRouteData;
            localStorage.setItem('cachedRouteDetails', JSON.stringify(cachedDetails));
        } catch (e) {
            console.error('Error saving route details to localStorage', e);
        }

        renderAllDirections(currentRouteData, isInitialLoad, false);
        updateDirectionButtons();
        renderMap(currentRouteData);

        if (scrollToStationId) {
            await new Promise(resolve => setTimeout(resolve, 400));
            const activeList = currentDirection === 1 ? stationListGoContent : stationListBackContent;
            const targetStationCard = activeList.querySelector(`[data-station-id="${scrollToStationId}"]`);
            if (targetStationCard) {
                targetStationCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
                targetStationCard.style.transition = 'background-color 0.5s';
                targetStationCard.style.backgroundColor = 'rgba(59, 130, 246, 0.2)';
                setTimeout(() => {
                    targetStationCard.style.backgroundColor = '';
                }, 1500);
            }

            if (map && currentRouteData.allStations) {
                const targetStationEdge = currentRouteData.allStations.edges.find(
                    edge => String(edge.node.id) === String(scrollToStationId) && edge.goBack === currentDirection
                );
                if (targetStationEdge?.node?.lat && targetStationEdge?.node?.lon) {
                    map.flyTo([targetStationEdge.node.lat, targetStationEdge.node.lon], 18, {
                        animate: true,
                        duration: 1.5,
                    });
                    const targetLayerGroup = currentDirection === 1 ? goLayerGroup : backLayerGroup;
                    targetLayerGroup.eachLayer(layer => {
                        if (
                            layer.getLatLng &&
                            layer.getLatLng().lat === targetStationEdge.node.lat &&
                            layer.getLatLng().lng === targetStationEdge.node.lon
                        ) {
                            layer.openPopup();
                        }
                    });
                }
            }
        }
    } catch (error) {
        console.error('Failed to fetch route details:', error);
        const isTrulyOffline = !navigator.onLine;
        const cachedDetails = JSON.parse(localStorage.getItem('cachedRouteDetails') || '{}');
        const cachedData = cachedDetails[routeId];

        if (cachedData) {
            if (isTrulyOffline) {
                showToast(t('networkErrorCriticalTitle'), 'error');
                renderAllDirections(cachedData, isInitialLoad, true);
            } else {
                showToast(t('networkErrorWarningMessage'), 'warning');
                renderAllDirections(cachedData, isInitialLoad, false);
            }
            currentRouteData = cachedData;
            updateDirectionButtons();
            renderMap(cachedData);
        } else {
            showToast(t('networkErrorCriticalMessage'), 'error');
            currentRouteData = null;
            renderOfflineUncachedState();
        }
    } finally {
        trackerLoading.style.display = 'none';
        updateCountdownButton.disabled = false;
        isLoadingBusData = false;
    }
}

function initDragPanel() {
    const dragHandle = document.getElementById('dragHandle');
    const panel = document.getElementById('estimateTimesSection');
    let isDragging = false;
    let startY;
    let startHeight;

    const onDragStart = e => {
        isDragging = true;
        startY = e.touches ? e.touches[0].clientY : e.clientY;
        startHeight = panel.offsetHeight;
        panel.style.transition = 'none';
        document.body.style.cursor = 'ns-resize';
        e.preventDefault();
    };

    const onDragMove = e => {
        if (!isDragging) return;
        const contentWrapper = document.getElementById('content-wrapper');
        const currentY = e.touches ? e.touches[0].clientY : e.clientY;
        const deltaY = startY - currentY;
        const newHeight = Math.min(Math.max(startHeight + deltaY, 60), contentWrapper.offsetHeight);
        panel.style.height = `${newHeight}px`;
        if (map) map.invalidateSize();
    };

    const onDragEnd = () => {
        isDragging = false;
        panel.style.transition = '';
        document.body.style.cursor = '';
        if (map) map.invalidateSize();
    };

    dragHandle.addEventListener('mousedown', onDragStart);
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragEnd);
    dragHandle.addEventListener('touchstart', onDragStart, { passive: false });
    document.addEventListener('touchmove', onDragMove, { passive: true });
    document.addEventListener('touchend', onDragEnd);
}

function initSwipeDirection() {
    const estimateTimesSection = document.getElementById('estimateTimesSection');
    let touchStartX = 0;
    let touchStartY = 0;
    let touchEndX = 0;
    let touchEndY = 0;

    estimateTimesSection.addEventListener(
        'touchstart',
        e => {
            if (e.target.closest('#dragHandle') || e.touches.length !== 1) return;
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            touchEndX = 0;
            touchEndY = 0;
        },
        { passive: true }
    );
    estimateTimesSection.addEventListener(
        'touchmove',
        e => {
            if (e.touches.length !== 1) return;
            touchEndX = e.touches[0].clientX;
            touchEndY = e.touches[0].clientY;
        },
        { passive: true }
    );
    estimateTimesSection.addEventListener('touchend', e => {
        if (e.target.closest('#dragHandle') || touchEndX === 0) return;
        const diffX = touchStartX - touchEndX;
        const diffY = touchStartY - touchEndY;
        if (Math.abs(diffX) > 50 && Math.abs(diffX) > Math.abs(diffY)) {
            handleDirectionToggle(diffX > 0 ? 2 : 1);
        }
        touchStartX = touchStartY = touchEndX = touchEndY = 0;
    });
}

let routeInitialized = false;
let isRouteActive = false;
let countdownInterval = null;

function ensureMapInitialized() {
    if (map || typeof L === 'undefined') return;
    map = L.map('map').setView([22.6273, 120.3014], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
    map.createPane('routePane').style.zIndex = 350;
    map.createPane('stationPane').style.zIndex = 450;
    map.createPane('busPane').style.zIndex = 550;

    goLayerGroup = L.layerGroup().addTo(map);
    backLayerGroup = L.layerGroup();
    goBusLayerGroup = L.layerGroup().addTo(map);
    backBusLayerGroup = L.layerGroup().addTo(map);
}

export function initRoutePage() {
    if (routeInitialized) return;
    routeInitialized = true;

    busTrackerPage = document.getElementById('busTrackerPage');
    trackerLoading = document.getElementById('trackerLoading');
    routeTitle = document.getElementById('routeTitle');
    routeDescription = document.getElementById('routeDescription');
    stationListGo = document.getElementById('stationListGo');
    stationListBack = document.getElementById('stationListBack');
    stationListGoContent = document.getElementById('stationListGoContent');
    stationListBackContent = document.getElementById('stationListBackContent');
    goDirectionButton = document.getElementById('goDirectionButton');
    backDirectionButton = document.getElementById('backDirectionButton');
    updateCountdownButton = document.getElementById('updateCountdown');
    favoriteActionButton = document.getElementById('favoriteActionButton');
    favoriteActionIcon = document.getElementById('favoriteActionIcon');
    favoriteActionText = document.getElementById('favoriteActionText');
    selectGroupModal = document.getElementById('selectGroupModal');
    selectGroupModalBody = document.getElementById('selectGroupModalBody');
    closeSelectGroupModal = document.getElementById('closeSelectGroupModal');

    countdownTimer = {
        remaining: updateInterval,
        updateButton: updateCountdownButton,
        updateDisplay() {
            document.getElementById('updateCountdownText').textContent = `${this.remaining}${t('updateCountdown')}`;
        },
        reset() {
            const icon = this.updateButton.querySelector('.material-icons-outlined');
            icon.classList.add('spin-update');
            setTimeout(() => icon.classList.remove('spin-update'), 500);
            this.remaining = updateInterval;
            this.updateDisplay();
        },
        async update() {
            this.reset();
            if (isRouteActive && currentRouteId) {
                await loadBusData(currentRouteId, false);
            }
        },
    };

    goDirectionButton.addEventListener('click', () => handleDirectionToggle(1));
    backDirectionButton.addEventListener('click', () => handleDirectionToggle(2));
    updateCountdownButton.addEventListener('click', () => countdownTimer.update());

    favoriteActionButton.addEventListener('click', () => {
        if (!isRouteActive) return;
        if (currentStationContext) {
            const isFav = isFavorite(
                currentStationContext.routeId,
                currentStationContext.stationId,
                currentStationContext.direction
            );
            if (isFav) {
                removeFavorite(currentStationContext);
                loadBusData(currentRouteId, false);
            } else {
                showSelectGroupModal(currentStationContext);
            }
            hideFavoriteButton();
        }
    });

    closeSelectGroupModal.addEventListener('click', () => {
        selectGroupModal.classList.remove('show');
    });

    document.addEventListener('click', e => {
        if (!isRouteActive) return;
        if (!favoriteActionButton.contains(e.target) && favoriteActionButton.classList.contains('show')) {
            hideFavoriteButton();
        }
    });

    initDragPanel();
    initSwipeDirection();

    window.addEventListener('resize', () => {
        if (isRouteActive) updateDirectionButtons();
    });

    window.addEventListener('online', () => {
        if (!isRouteActive) return;
        updateCountdownButton.style.display = 'flex';
        countdownTimer.update();
    });
    window.addEventListener('offline', () => {
        if (!isRouteActive) return;
        updateCountdownButton.style.display = 'none';
    });
    document.addEventListener('visibilitychange', () => {
        if (isRouteActive && document.visibilityState === 'visible') {
            setTimeout(() => {
                if (isRouteActive && navigator.onLine) countdownTimer.update();
            }, 1000);
        }
    });
}

export async function activateRoutePage(navState = {}) {
    initRoutePage();
    const { routeId, direction, stationId, name, desc } = parseRouteParams();
    if (!routeId) {
        navigateTo(PAGE_URLS.dynamic, { replace: true });
        return;
    }

    isRouteActive = true;
    currentRouteId = String(routeId);
    currentDirection = direction;
    loadFavorites();

    updateInterval = parseInt(localStorage.getItem('updateInterval'), 10) || 20;

    allRoutes = getCachedRoutes(getCurrentLang()) || [];
    if (allRoutes.length === 0) {
        fetchAndCacheRoutes(getCurrentLang())
            .then(routes => {
                allRoutes = routes;
            })
            .catch(() => {});
    }

    const matched = allRoutes.find(r => String(r.id) === currentRouteId);
    currentRouteName = navState.name || name || matched?.name || currentRouteId;
    currentRouteDesc = navState.desc || desc || matched?.description || '';

    routeTitle.textContent = currentRouteName;
    routeDescription.textContent = currentRouteDesc;
    updateSEO(currentRouteName, currentRouteDesc);

    ensureMapInitialized();
    updateTrackerLayout();
    if (map) {
        setTimeout(() => map.invalidateSize(), 60);
    }

    if (navigator.onLine) {
        updateCountdownButton.style.display = 'flex';
    } else {
        updateCountdownButton.style.display = 'none';
    }
    countdownTimer.reset();

    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(() => {
        if (!isRouteActive) return;
        if (navigator.onLine) {
            updateCountdownButton.style.display = 'flex';
            countdownTimer.remaining--;
            if (countdownTimer.remaining <= 0) {
                countdownTimer.update();
            }
            countdownTimer.updateDisplay();
        } else {
            updateCountdownButton.style.display = 'none';
        }
    }, 1000);

    await loadBusData(currentRouteId, true, stationId);
    startInfoCycler();
}

export function deactivateRoutePage() {
    isRouteActive = false;
    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }
    if (infoCyclerInterval) {
        clearInterval(infoCyclerInterval);
        infoCyclerInterval = null;
    }
    if (updateCountdownButton) updateCountdownButton.style.display = 'none';
    if (favoriteActionButton) hideFavoriteButton();
    if (selectGroupModal) selectGroupModal.classList.remove('show');
}
