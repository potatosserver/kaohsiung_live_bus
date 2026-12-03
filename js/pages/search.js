import { getRouteUrl } from '../config.js';
import { navigateTo } from '../router.js';
import {
    categoryDisplayMap,
    categoryFilters,
    getCurrentLang,
    t,
    translations,
} from '../i18n.js';
import { ApiParser, fetchAPI, getCachedRoutes } from '../api.js';
import { initCommonPage, showToast } from '../ui-common.js';

const PREFIX_ORDER = {
    '': 0,
    '紅': 1,
    '橘': 2,
    '黃': 3,
    '綠': 4,
    'E': 5,
    'H': 6,
    'JOY H': 7,
    'T': 8,
};

const CATEGORY_TAG_MAP = {
    main: '幹線公車',
    express: '快線公車',
    taxi: '公車式小黃',
    other: '其他',
    general: '一般公車',
};

const UI_PREFIX_TO_CATEGORY = {
    '幹線': 'main',
    '快線': 'express',
    'E': 'express',
    '公車小黃': 'taxi',
    '小黃': 'taxi',
    '其他': 'other',
};

let allRoutes = [];
let normalizedRoutes = [];
let selectedCategoryPrefix = '';

let routeSearchInput;
let categoryDisplay;
let routeListContainer;
let initialLoading;
let noResultsMessage;
let filterKeyboard;

function parseRouteCode(rawName) {
    const name = (rawName || '').trim();
    let prefix = '';
    let numberStr = '';
    let variant = '';

    let m;
    if ((m = name.match(/^JOY\s*H\s*(\d+)([A-Za-z]\d*)?/i))) {
        prefix = 'JOY H';
        numberStr = m[1];
        variant = (m[2] || '').toUpperCase();
    } else if ((m = name.match(/^(紅|橘|黃|綠)\s*(\d+)([A-Za-z]\d*)?/))) {
        prefix = m[1];
        numberStr = m[2];
        variant = (m[3] || '').toUpperCase();
    } else if ((m = name.match(/^(E|T|H)\s*(\d+)([A-Za-z]\d*)?/i))) {
        prefix = m[1].toUpperCase();
        numberStr = m[2];
        variant = (m[3] || '').toUpperCase();
    } else if ((m = name.match(/^(\d+)([A-Za-z]\d*)?/))) {
        prefix = '';
        numberStr = m[1];
        variant = (m[2] || '').toUpperCase();
    }

    const number = numberStr ? parseInt(numberStr, 10) : Infinity;
    const cleanNumStr = numberStr ? String(number) : '';

    let subRank = 0;
    if (/測試路線/.test(name)) subRank += 1000;
    if (/區間/.test(name)) subRank += 30;
    if (/延駛|延\b|延$/.test(name)) subRank += 20;
    if (/繞/.test(name)) subRank += 15;
    if (/副/.test(name)) subRank += 10;
    if (/接駁/.test(name)) subRank += 5;
    if (/公車式小黃/.test(name)) subRank += 2;
    if (/[()]/.test(name) && subRank === 0) subRank += 1;

    return { prefix, numberStr, cleanNumStr, number, variant, subRank };
}

function normalizeAndClassifyRoutes(rawList, options = {}) {
    const { includeInactive = false } = options;
    const routeMap = new Map();

    for (const item of rawList || []) {
        if (!includeInactive && item.inuse === 0) continue;

        const key = item.routeuid || item.subrouteuid || item.routeid || item.id;
        if (!key) continue;
        if (!routeMap.has(key)) {
            routeMap.set(key, { key, primary: item, directions: [item] });
        } else {
            const group = routeMap.get(key);
            group.directions.push(item);
            if (item.direction === 0 && group.primary.direction !== 0) {
                group.primary = item;
            }
        }
    }

    const normText = s => (s || '').replace(/臺/g, '台').toLowerCase();
    const normalized = [];

    for (const { key, primary, directions } of routeMap.values()) {
        const routeNameZh = primary.routename_zh_tw || primary.name || '';
        const typeTokens = (primary.routetype_zh_tw || '')
            .split(',')
            .map(s => s.trim())
            .filter(Boolean);

        const categories = new Set();
        for (const [catKey, tagName] of Object.entries(CATEGORY_TAG_MAP)) {
            if (typeTokens.includes(tagName)) {
                categories.add(catKey);
            }
        }

        const parsed = parseRouteCode(routeNameZh);
        const codes = [primary.routeid || primary.id, primary.subrouteid, primary.gxcode, primary.routeuid]
            .filter(Boolean)
            .map(c => String(c).toUpperCase());

        const headsignDisplay =
            primary.headsign_zh_tw_corrected ||
            primary.headsign_zh_tw ||
            primary.description ||
            `${primary.departurestopname_zh_tw || ''}－${primary.destinationstopname_zh_tw || ''}`;

        const searchFields = {
            nameNorm: normText(routeNameZh),
            masterNameNorm: normText(primary.masterroutename_zh_tw),
            headsignNorm: normText(
                directions
                    .map(d =>
                        [
                            d.headsign_zh_tw || d.headsign_zh_tw_corrected || d.description,
                            d.departurestopname_zh_tw || d.departurestopname_zh_tw_corrected,
                            d.destinationstopname_zh_tw || d.destinationstopname_zh_tw_corrected,
                        ].join(' ')
                    )
                    .join(' ')
            ),
            extraNorm: normText(
                [
                    primary.masterroutedesc_zh_tw,
                    primary.operatorname,
                    primary.routename_en,
                    primary.headsign_en || primary.headsign_en_corrected,
                    primary.routetype_zh_tw,
                ].join(' ')
            ),
        };

        normalized.push({
            ...primary,
            _key: key,
            directions,
            headsignDisplay,
            typeTokens,
            categories,
            parsed,
            codes,
            searchFields,
            isTest: /測試路線/.test(routeNameZh),
        });
    }

    return normalized;
}

function parseQuery(rawQuery) {
    const q = (rawQuery || '').trim();
    if (!q) return { mode: 'empty', raw: '' };

    let m;
    if ((m = q.match(/^(\d+)$/))) {
        return { mode: 'num', qNum: m[1], qInt: parseInt(m[1], 10), qVar: '', raw: q };
    }
    if ((m = q.match(/^(\d+)([A-Za-z]\d*)$/))) {
        return { mode: 'num_var', qNum: m[1], qInt: parseInt(m[1], 10), qVar: m[2].toUpperCase(), raw: q };
    }
    if ((m = q.match(/^(紅|橘|黃|綠)$/))) {
        return { mode: 'prefix_only', qPrefix: m[1], qNum: '', qVar: '', raw: q };
    }
    if ((m = q.match(/^(紅|橘|黃|綠)\s*(\d+)([A-Za-z]\d*)?$/))) {
        return {
            mode: 'prefixed',
            qPrefix: m[1],
            qNum: m[2],
            qInt: parseInt(m[2], 10),
            qVar: (m[3] || '').toUpperCase(),
            raw: q,
        };
    }
    if ((m = q.match(/^JOY\s*H\s*(\d*)([A-Za-z]\d*)?$/i))) {
        return {
            mode: m[1] ? 'prefixed' : 'prefix_only',
            qPrefix: 'JOY H',
            qNum: m[1] || '',
            qInt: m[1] ? parseInt(m[1], 10) : NaN,
            qVar: (m[2] || '').toUpperCase(),
            raw: q,
        };
    }
    if ((m = q.match(/^(E|T|H)\s*(\d*)([A-Za-z]\d*)?$/i))) {
        return {
            mode: m[2] ? 'prefixed' : 'prefix_only',
            qPrefix: m[1].toUpperCase(),
            qNum: m[2] || '',
            qInt: m[2] ? parseInt(m[2], 10) : NaN,
            qVar: (m[3] || '').toUpperCase(),
            raw: q,
        };
    }
    return { mode: 'text', qNorm: q.replace(/臺/g, '台').toLowerCase(), qUpper: q.toUpperCase(), raw: q };
}

function compareRoutesBase(a, b) {
    if (a.isTest !== b.isTest) return a.isTest ? 1 : -1;
    const pa = a.parsed;
    const pb = b.parsed;

    const oa = PREFIX_ORDER[pa.prefix] ?? 99;
    const ob = PREFIX_ORDER[pb.prefix] ?? 99;
    if (oa !== ob) return oa - ob;
    if (pa.number !== pb.number) return pa.number - pb.number;
    if (pa.variant !== pb.variant) {
        if (!pa.variant) return -1;
        if (!pb.variant) return 1;
        return pa.variant.localeCompare(pb.variant, 'en', { numeric: true });
    }
    if (pa.subRank !== pb.subRank) return pa.subRank - pb.subRank;
    return (a.routename_zh_tw || a.name || '').localeCompare(b.routename_zh_tw || b.name || '', 'zh-Hant', {
        numeric: true,
    });
}

function searchAndSortRoutes(routesPool, rawQuery = '', category = 'all') {
    const pool = category === 'all' ? routesPool : routesPool.filter(r => r.categories.has(category));
    const qp = parseQuery(rawQuery);

    if (qp.mode === 'empty') {
        return [...pool].sort(compareRoutesBase).map(r => ({ ...r, _score: 0, _matchReason: '' }));
    }

    const matched = [];
    for (const r of pool) {
        const p = r.parsed;
        let score = Infinity;
        let reason = '';

        if (qp.mode === 'num' || qp.mode === 'num_var') {
            const qUpper = qp.raw.toUpperCase();
            const varMatch = !qp.qVar || p.variant === qp.qVar || p.variant.startsWith(qp.qVar);
            const exactVarMatch = !qp.qVar || p.variant === qp.qVar;

            if (p.prefix === '' && p.number === qp.qInt && varMatch) {
                score = exactVarMatch ? 100 : 110;
                reason = '正線號碼精準';
            } else if (
                qp.mode === 'num' &&
                p.prefix === '' &&
                (p.numberStr.startsWith(qp.qNum) || p.cleanNumStr.startsWith(qp.qNum))
            ) {
                score = 200;
                reason = '正線號碼前綴';
            } else if (p.prefix !== '' && p.number === qp.qInt && varMatch) {
                score = exactVarMatch ? 300 : 310;
                reason = '接駁/前綴號碼精準';
            } else if (
                qp.mode === 'num' &&
                p.prefix !== '' &&
                (p.numberStr.startsWith(qp.qNum) || p.cleanNumStr.startsWith(qp.qNum))
            ) {
                score = 400;
                reason = '接駁/前綴號碼開頭';
            } else if (qp.raw.length >= 2 && r.codes.includes(qUpper)) {
                score = 500;
                reason = '代號精準匹配';
            } else if (qp.raw.length >= 3 && r.codes.some(c => c.startsWith(qUpper))) {
                score = 600;
                reason = '代號前綴匹配';
            } else if (qp.mode === 'num' && p.numberStr && p.numberStr.includes(qp.qNum)) {
                score = p.prefix === '' ? 700 : 750;
                reason = '號碼包含';
            } else if (
                qp.mode === 'num' &&
                !p.numberStr &&
                (r.routename_zh_tw || r.name || '').includes(qp.qNum)
            ) {
                score = 800;
                reason = '名稱包含';
            }
        } else if (qp.mode === 'prefix_only') {
            const prefixOk = p.prefix === qp.qPrefix || (qp.qPrefix === 'H' && p.prefix === 'JOY H');
            if (prefixOk) {
                score = p.prefix === qp.qPrefix ? 100 : 150;
                reason = '前綴分類';
            } else if (r.searchFields.nameNorm.startsWith(qp.qPrefix.toLowerCase())) {
                score = 200;
                reason = '名稱開頭';
            }
        } else if (qp.mode === 'prefixed') {
            const prefixOk = p.prefix === qp.qPrefix || (qp.qPrefix === 'H' && p.prefix === 'JOY H');
            if (prefixOk) {
                const prefixPenalty = p.prefix === qp.qPrefix ? 0 : 50;
                const varMatch = !qp.qVar || p.variant === qp.qVar || p.variant.startsWith(qp.qVar);
                const exactVarMatch = !qp.qVar || p.variant === qp.qVar;
                if (p.number === qp.qInt && varMatch) {
                    score = (exactVarMatch ? 100 : 110) + prefixPenalty;
                    reason = '前綴+號碼精準';
                } else if (!qp.qVar && (p.numberStr.startsWith(qp.qNum) || p.cleanNumStr.startsWith(qp.qNum))) {
                    score = 200 + prefixPenalty;
                    reason = '前綴+號碼開頭';
                }
            }
        } else if (qp.mode === 'text') {
            if (r.codes.includes(qp.qUpper)) {
                score = 100;
                reason = '代碼精準';
            } else if (qp.qUpper.length >= 3 && r.codes.some(c => c.startsWith(qp.qUpper))) {
                score = 150;
                reason = '代碼前綴';
            } else if (r.searchFields.nameNorm.startsWith(qp.qNorm)) {
                score = 200;
                reason = '名稱開頭';
            } else if (r.searchFields.nameNorm.includes(qp.qNorm) || r.searchFields.masterNameNorm.includes(qp.qNorm)) {
                score = 300;
                reason = '名稱包含';
            } else if (r.searchFields.headsignNorm.includes(qp.qNorm)) {
                score = 400;
                reason = '起訖站匹配';
            } else if (r.searchFields.extraNorm.includes(qp.qNorm)) {
                score = 500;
                reason = '描述/英文匹配';
            }
        }

        if (score < Infinity) {
            matched.push({ route: r, score, reason });
        }
    }

    matched.sort((a, b) => {
        if (a.route.isTest !== b.route.isTest) return a.route.isTest ? 1 : -1;
        if (a.score !== b.score) return a.score - b.score;
        return compareRoutesBase(a.route, b.route);
    });

    return matched.map(({ route, score, reason }) => ({
        ...route,
        _score: score,
        _matchReason: reason,
    }));
}

function displayInitialPrompt() {
    routeListContainer.innerHTML = `
        <div id="initialPrompt" class="text-center col-span-full py-10 text-slate-500">
            <p class="text-lg">${t('routeSelectionSubtitle')}</p>
        </div>`;
    noResultsMessage.style.display = 'none';
}

function displayRoutes(routes) {
    routeListContainer.innerHTML = '';
    if (routes.length === 0 && allRoutes.length > 0) {
        noResultsMessage.style.display = 'block';
    } else {
        noResultsMessage.style.display = 'none';
    }

    const seen = new Set();
    routes.forEach(route => {
        if (seen.has(route.id)) return;
        seen.add(route.id);

        const card = document.createElement('div');
        card.className =
            'route-card p-4 bg-white rounded-lg shadow-md cursor-pointer border-l-4 border-transparent hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors';
        card.dataset.routeId = route.id;
        card.dataset.routeName = route.name;
        card.dataset.routeDesc = route.description || '';
        card.innerHTML = `
            <h3 class="font-bold text-lg text-slate-800 dark:text-slate-200">${route.name}</h3>
            <p class="text-sm text-slate-600 dark:text-slate-400 mt-1">${route.description || '&nbsp;'}</p>
        `;
        card.addEventListener('click', () => {
            navigateTo(getRouteUrl(card.dataset.routeId), {
                state: {
                    name: card.dataset.routeName,
                    desc: card.dataset.routeDesc,
                },
            });
        });
        routeListContainer.appendChild(card);
    });
}

function applySearch(searchTerm) {
    const trimmed = (searchTerm || '').trim();
    if (!trimmed && !selectedCategoryPrefix) {
        if (allRoutes.length === 0) {
            routeListContainer.innerHTML = `<p class="text-center py-10 text-red-500">${t('loadingRoutesError')}</p>`;
        } else {
            displayInitialPrompt();
        }
        return;
    }

    if (normalizedRoutes.length === 0 && allRoutes.length > 0) {
        normalizedRoutes = normalizeAndClassifyRoutes(allRoutes);
    }

    let category = 'all';
    let query = trimmed;
    if (selectedCategoryPrefix && UI_PREFIX_TO_CATEGORY[selectedCategoryPrefix]) {
        category = UI_PREFIX_TO_CATEGORY[selectedCategoryPrefix];
        query = (routeSearchInput.value || '').trim();
    }

    const lang = getCurrentLang();
    const results = searchAndSortRoutes(normalizedRoutes, query, category);
    const displayList = results.map(r => ({
        ...r,
        id: r.routeid || r.id,
        name: lang === 'en' ? r.routename_en || r.routename_zh_tw || r.name : r.routename_zh_tw || r.name,
        description:
            lang === 'en'
                ? r.headsign_en_corrected || r.headsign_en || r.description || ''
                : r.headsignDisplay || r.description || '',
    }));

    displayRoutes(displayList);
}

function resetSearch() {
    selectedCategoryPrefix = '';
    routeSearchInput.value = '';
    categoryDisplay.textContent = t('allRoutes');
    if (allRoutes.length > 0) {
        applySearch('');
    }
}

function applyKeyboardTranslations() {
    const lang = getCurrentLang();
    routeSearchInput.placeholder = t('routeSearchPlaceholder', lang);
    categoryDisplay.textContent = t('allRoutes', lang);
    filterKeyboard.querySelectorAll('button[data-type="category"]').forEach(button => {
        const filterValue = button.dataset.filter;
        const categoryFilter = categoryFilters.find(cat => cat.filterValue === filterValue);
        if (categoryFilter && translations[lang][categoryFilter.i18nKey]) {
            if (filterValue === '小黃') {
                button.querySelector('.bus-text').textContent = t('bus', lang);
                button.querySelector('.taxi-text').textContent = t('taxi', lang);
            } else {
                button.textContent = t(categoryFilter.i18nKey, lang);
            }
        }
    });
}

async function initRouteSelection() {
    const lang = getCurrentLang();
    let hasCachedData = false;
    const cached = getCachedRoutes(lang);
    if (cached && cached.length > 0) {
        allRoutes = cached;
        normalizedRoutes = normalizeAndClassifyRoutes(allRoutes);
        displayInitialPrompt();
        hasCachedData = true;
    } else {
        initialLoading.style.display = 'block';
        routeListContainer.innerHTML = '';
    }

    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);
        const data = await fetchAPI('routes', {}, { signal: controller.signal });
        clearTimeout(timeoutId);

        allRoutes = ApiParser.parseRoutes(data.data, lang);
        normalizedRoutes = normalizeAndClassifyRoutes(allRoutes);

        try {
            localStorage.setItem('cachedRoutes', JSON.stringify(allRoutes));
            localStorage.setItem('cachedRoutesLang', lang);
        } catch (e) {
            console.error('Error saving routes to localStorage', e);
        }

        if (!hasCachedData || (!selectedCategoryPrefix && routeSearchInput.value === '')) {
            displayInitialPrompt();
        } else {
            applySearch(selectedCategoryPrefix + routeSearchInput.value);
        }
    } catch (fetchError) {
        console.warn('API fetch failed. Using cache.', fetchError);
        if (!hasCachedData) {
            allRoutes = [];
            normalizedRoutes = [];
            routeListContainer.innerHTML = `<p class="text-center py-10 text-red-500">${t('loadingRoutesError')}</p>`;
        } else {
            showToast(t('networkErrorWarningMessage'), 'warning');
        }
    } finally {
        initialLoading.style.display = 'none';
    }
}

let searchInitialized = false;

export function initSearchPage() {
    if (searchInitialized) return;
    searchInitialized = true;

    routeSearchInput = document.getElementById('routeSearchInput');
    categoryDisplay = document.getElementById('categoryDisplay');
    routeListContainer = document.getElementById('routeListContainer');
    initialLoading = document.getElementById('initialLoading');
    noResultsMessage = document.getElementById('noResultsMessage');
    filterKeyboard = document.getElementById('filterKeyboard');

    applyKeyboardTranslations();

    filterKeyboard.addEventListener('click', e => {
        const button = e.target.closest('button');
        if (!button) return;
        const value = button.dataset.filter;
        const type = button.dataset.type;

        button.classList.add('active-keyboard-button');
        setTimeout(() => button.classList.remove('active-keyboard-button'), 150);

        if (type === 'category') {
            const categoryObj = categoryFilters.find(cat => cat.filterValue === value);
            selectedCategoryPrefix = categoryObj ? categoryObj.prefix : value;
            categoryDisplay.textContent = t(categoryDisplayMap[value] || 'allRoutes');
            routeSearchInput.value = '';
        } else if (type === 'number') {
            routeSearchInput.value += value;
        } else if (type === 'action') {
            if (value === 'reset') {
                resetSearch();
            } else if (value === 'backspace') {
                routeSearchInput.value = routeSearchInput.value.slice(0, -1);
            }
        }

        const fullSearchTerm = selectedCategoryPrefix + routeSearchInput.value;
        applySearch(fullSearchTerm);
    });

    window.addEventListener('nav:reset-search', () => {
        resetSearch();
    });

    window.addEventListener('app:language-changed', () => {
        applyKeyboardTranslations();
        if (allRoutes.length > 0) {
            initRouteSelection();
        }
    });
}

export function activateSearchPage() {
    initSearchPage();
    applyKeyboardTranslations();
    if (allRoutes.length === 0 || routeDataLang !== getCurrentLang()) {
        initRouteSelection();
    }
}

export function deactivateSearchPage() {}
