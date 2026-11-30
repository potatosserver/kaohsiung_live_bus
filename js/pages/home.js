import { PAGE_URLS, getRouteUrl } from '../config.js';
import { getCurrentLang, t } from '../i18n.js';
import { fetchAPI, fetchAndCacheRoutes, getCachedRoutes } from '../api.js';
import { loadFavorites } from '../favorites-store.js';
import { initCommonPage, initSplashScreen } from '../ui-common.js';

function getWeatherDescription(code) {
    const map = {
        0: 'weatherClear',
        1: 'weatherMostlyClear',
        2: 'weatherPartlyCloudy',
        3: 'weatherOvercast',
        45: 'weatherFog',
        48: 'weatherDepositingFog',
        51: 'weatherDrizzleLight',
        53: 'weatherDrizzleModerate',
        55: 'weatherDrizzleDense',
        56: 'weatherFreezingDrizzleLight',
        57: 'weatherFreezingDrizzleDense',
        61: 'weatherRainLight',
        63: 'weatherRainModerate',
        65: 'weatherRainHeavy',
        66: 'weatherFreezingRainLight',
        67: 'weatherFreezingRainHeavy',
        71: 'weatherSnowLight',
        73: 'weatherSnowModerate',
        75: 'weatherSnowHeavy',
        77: 'weatherSnowGrains',
        80: 'weatherRainShowersLight',
        81: 'weatherRainShowersModerate',
        82: 'weatherRainShowersHeavy',
        85: 'weatherSnowShowersLight',
        86: 'weatherSnowShowersHeavy',
        95: 'weatherThunderstorm',
        96: 'weatherThunderstormHailLight',
        99: 'weatherThunderstormHailHeavy',
    };
    return t(map[code] || 'weatherUnknown');
}

function getWeatherIcon(code, isDay) {
    switch (code) {
        case 0: return isDay ? '☀️' : '🌙';
        case 1: return isDay ? '🌤️' : '☁️';
        case 2: return isDay ? '⛅' : '☁️';
        case 3: return '☁️';
        case 45:
        case 48: return '🌫️';
        case 51:
        case 53:
        case 55:
        case 61:
        case 63: return '🌧️';
        case 56:
        case 57:
        case 77:
        case 85:
        case 86: return '🌨️';
        case 65: return '☔';
        case 66:
        case 67: return '🧊🌧️';
        case 71:
        case 73:
        case 75: return '❄️';
        case 80:
        case 81:
        case 82: return '⛈️';
        case 95:
        case 96:
        case 99: return '⚡';
        default: return '❓';
    }
}

async function fetchWeather() {
    const weatherLoadingEl = document.getElementById('weatherLoading');
    const weatherErrorEl = document.getElementById('weatherErrorMessage');
    const weatherInfoEl = document.getElementById('weatherInfo');
    const temperatureEl = document.getElementById('temperature');
    const weatherDescEl = document.getElementById('weather-description');
    const weatherIconEl = document.getElementById('weather-icon');
    const apparentTempEl = document.getElementById('apparent-temperature');
    const humidityEl = document.getElementById('relative-humidity');
    const windSpeedEl = document.getElementById('wind-speed');
    const currentDateEl = document.getElementById('current-date');

    weatherLoadingEl.classList.remove('hidden');
    weatherErrorEl.classList.add('hidden');
    weatherInfoEl.classList.add('hidden');

    const lang = getCurrentLang();
    const today = new Date();
    const options = { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' };
    currentDateEl.textContent = today.toLocaleDateString(lang === 'zh' ? 'zh-TW' : 'en-US', options);

    const apiUrl =
        'https://api.open-meteo.com/v1/forecast?latitude=22.6273&longitude=120.3014&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&timezone=Asia%2FTaipei&forecast_days=1';

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        const response = await fetch(apiUrl, { signal: controller.signal });
        clearTimeout(timeoutId);

        if (!response.ok) throw new Error(`HTTP error: ${response.status}`);
        const data = await response.json();
        const current = data.current;
        if (!current) throw new Error(t('weatherLoadError'));

        temperatureEl.textContent = current.temperature_2m;
        apparentTempEl.textContent = `${current.apparent_temperature}°C`;
        humidityEl.textContent = `${current.relative_humidity_2m}%`;
        windSpeedEl.textContent = `${current.wind_speed_10m} km/h`;
        weatherDescEl.textContent = getWeatherDescription(current.weather_code);
        weatherIconEl.textContent = getWeatherIcon(current.weather_code, current.is_day);
        weatherInfoEl.classList.remove('hidden');
    } catch (error) {
        console.error('取得天氣資料時發生錯誤或超時:', error);
        weatherErrorEl.textContent = t('weatherLoadError');
        weatherErrorEl.classList.remove('hidden');
    } finally {
        weatherLoadingEl.classList.add('hidden');
    }
}

function renderAnnouncements(messages) {
    const announcementContent = document.getElementById('announcementContent');
    const noAnnouncementsMessage = document.getElementById('noAnnouncementsMessage');
    announcementContent.innerHTML = '';

    if (messages.length === 0) {
        noAnnouncementsMessage.classList.remove('hidden');
        announcementContent.appendChild(noAnnouncementsMessage);
        return;
    }

    noAnnouncementsMessage.classList.add('hidden');
    messages.forEach(msg => {
        const messageCard = document.createElement('div');
        messageCard.className =
            'announcement-item bg-blue-100 dark:bg-slate-700 p-3 rounded-lg shadow-sm mb-3 border border-blue-200 dark:border-slate-600';
        const routeNamesHtml = msg.routeNames
            .map(
                name =>
                    `<span class="inline-block px-2 py-0.5 rounded bg-blue-200 text-blue-800 font-medium text-xs dark:bg-blue-800 dark:text-blue-200">${name}</span>`
            )
            .join(' ');
        messageCard.innerHTML = `
            <h3 class="font-semibold text-slate-800 dark:text-slate-200">${routeNamesHtml} - ${msg.title}</h3>
            <p class="text-sm text-slate-600 dark:text-slate-400 mt-1">${msg.description}</p>
        `;
        announcementContent.appendChild(messageCard);
    });
}

async function fetchAnnouncements() {
    const announcementContent = document.getElementById('announcementContent');
    const announcementLoading = document.getElementById('announcementLoading');
    const noAnnouncementsMessage = document.getElementById('noAnnouncementsMessage');

    const favoriteData = loadFavorites();
    if (favoriteData.favorites.length === 0) {
        announcementLoading.classList.add('hidden');
        noAnnouncementsMessage.classList.remove('hidden');
        announcementContent.innerHTML = '';
        announcementContent.appendChild(noAnnouncementsMessage);
        return;
    }

    announcementLoading.classList.remove('hidden');
    noAnnouncementsMessage.classList.add('hidden');
    announcementContent.innerHTML = '';

    const uniqueRouteIds = [...new Set(favoriteData.favorites.map(fav => fav.routeId))];
    const allMessages = [];

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);

        const promises = uniqueRouteIds.map(routeId =>
            fetchAPI('clogs', { $filter: `routeid eq '${routeId}'` }, { signal: controller.signal })
        );
        const results = await Promise.allSettled(promises);
        clearTimeout(timeoutId);

        results.forEach((result, index) => {
            if (result.status === 'fulfilled' && result.value.data) {
                const routeId = uniqueRouteIds[index];
                const favRoute = favoriteData.favorites.find(fav => fav.routeId === routeId);
                const routeName = favRoute ? favRoute.routeName : `Route ${routeId}`;
                const alerts = result.value.data || [];

                alerts.forEach(alert => {
                    allMessages.push({
                        type: 'alert',
                        routeId: alert.routeid || routeId,
                        routeName: alert.routename_zh_tw || routeName,
                        id: alert.alertid,
                        title: alert.title || '公告',
                        description: alert.description || '',
                    });
                });
            }
        });

        const groupedMessages = new Map();
        allMessages.forEach(msg => {
            const key = `${msg.title}|||${msg.description}`;
            if (groupedMessages.has(key)) {
                const existing = groupedMessages.get(key);
                if (!existing.routeNames.includes(msg.routeName)) {
                    existing.routeNames.push(msg.routeName);
                }
            } else {
                groupedMessages.set(key, {
                    title: msg.title,
                    description: msg.description,
                    routeNames: [msg.routeName],
                });
            }
        });

        renderAnnouncements(Array.from(groupedMessages.values()));
    } catch (error) {
        console.error('取得訊息公告時發生錯誤:', error);
        announcementContent.innerHTML = `<p class="text-center py-4 text-red-500">${t('weatherLoadError')}</p>`;
    } finally {
        announcementLoading.classList.add('hidden');
    }
}

function handleEntryRedirects() {
    const urlParams = new URLSearchParams(window.location.search);
    const pathParts = window.location.pathname.split('/').filter(Boolean);

    // 若 /route/<id> 意外落入首頁，直接導向路線頁
    if (pathParts[0] === 'route' && pathParts[1]) {
        const params = new URLSearchParams(window.location.search);
        params.set('id', decodeURIComponent(pathParts[1]));
        window.location.replace(getRouteUrl(decodeURIComponent(pathParts[1]), {
            direction: params.get('dir') || undefined,
            stationId: params.get('station') || undefined,
        }));
        return true;
    }

    // 向下相容舊版 ?route=xxx 或 ?page=xxx 查詢參數
    const routeParam = urlParams.get('route');
    if (routeParam) {
        window.location.replace(
            getRouteUrl(routeParam, {
                stationId: urlParams.get('station') || undefined,
                direction: urlParams.get('dir') || undefined,
            })
        );
        return true;
    }

    const pageParam = urlParams.get('page');
    if (pageParam && PAGE_URLS[pageParam] && pageParam !== 'home') {
        window.location.replace(PAGE_URLS[pageParam]);
        return true;
    }

    // 若使用者非點擊底部導覽列「首頁」且為本工作階段初次進入，依 defaultStartPage 導向
    const isManualStay = urlParams.get('stay') === '1';
    const hasRoutedSession = sessionStorage.getItem('startPageRouted') === 'true';
    if (!isManualStay && !hasRoutedSession) {
        sessionStorage.setItem('startPageRouted', 'true');
        const defaultStartPage = localStorage.getItem('defaultStartPage') || 'home';
        if (defaultStartPage !== 'home' && PAGE_URLS[defaultStartPage]) {
            window.location.replace(PAGE_URLS[defaultStartPage]);
            return true;
        }
    }
    return false;
}

document.addEventListener('DOMContentLoaded', () => {
    if (handleEntryRedirects()) return;

    initCommonPage('home');

    // 背景預先快取路線資料，加速切換到搜尋頁
    if (!getCachedRoutes()) {
        fetchAndCacheRoutes().catch(() => {});
    }

    const initPromise = Promise.allSettled([fetchWeather(), fetchAnnouncements()]);
    initSplashScreen(initPromise);
});
