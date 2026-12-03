import { getRouteUrl } from '../config.js';
import { navigateTo } from '../router.js';
import { t } from '../i18n.js';
import { ApiParser, fetchAPI, fetchCustomEstimates } from '../api.js';
import {
    getFavoriteData,
    isFavorite,
    loadFavorites,
    removeFavorite,
    saveFavorites,
} from '../favorites-store.js';
import { customConfirm, customPrompt, initCommonPage, showToast } from '../ui-common.js';

let activeGroupId = 'all';
let draggedGroupTab = null;
let placeholder = null;
let ghost = null;
let startYTouch = 0;
let startTop = 0;
let isDraggingTouch = false;

let draggedGroupItem = null;
let groupPlaceholder = null;
let groupGhost = null;
let startYGroupTouch = 0;
let startTopGroup = 0;

let currentStationContext = null;
let favoriteButtonHideTimeout = null;
let favoriteUpdateInterval = null;

let favoritePage;
let favoriteListContainer;
let noFavoritesMessage;
let favoriteGroupTabsContainer;
let favoriteActionButton;
let favoriteActionIcon;
let favoriteActionText;
let manageGroupsModal;
let manageGroupsModalBody;
let closeManageGroupsModal;
let addNewGroupBtn;

function createTimePillHtml(estimate) {
    let timeDisplay = t('lastBusDeparted');
    let pillBgColorClass = 'bg-slate-200 text-slate-600';

    if (!estimate) {
        timeDisplay = t('noData');
    } else if (estimate.isSuspended || !estimate.isOperationDay) {
        timeDisplay = '停駛';
        pillBgColorClass = 'bg-red-200 text-red-800';
    } else if (estimate.isConstruction) {
        timeDisplay = '施工中';
        pillBgColorClass = 'bg-orange-200 text-orange-800';
    } else if (
        estimate.etas &&
        estimate.etas.length > 0 &&
        estimate.etas[0].etaTime !== null &&
        estimate.etas[0].etaTime !== undefined &&
        estimate.etas[0].etaTime >= 0
    ) {
        const closestEta = estimate.etas.reduce(
            (minEta, currentEta) => {
                const minTime = minEta.etaTime !== null && minEta.etaTime >= 0 ? minEta.etaTime : Infinity;
                const currentTime = currentEta.etaTime !== null && currentEta.etaTime >= 0 ? currentEta.etaTime : Infinity;
                return currentTime < minTime ? currentEta : minEta;
            },
            { etaTime: Infinity }
        );
        if (closestEta.etaTime !== Infinity) {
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
        }
    } else if (estimate.estimateTime !== undefined && estimate.estimateTime !== null && estimate.estimateTime >= 0) {
        const etaTime = estimate.estimateTime;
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
    } else if (estimate.comeTime) {
        timeDisplay = estimate.comeTime;
        pillBgColorClass = 'bg-slate-200 text-slate-600';
    } else if (estimate.nextBusTime) {
        timeDisplay = estimate.nextBusTime;
        pillBgColorClass = 'bg-slate-200 text-slate-600';
    } else if (estimate.isEvent) {
        timeDisplay = '活動影響';
        pillBgColorClass = 'bg-purple-200 text-purple-800';
    }

    return `<div class="time-pill px-3 py-1 ${pillBgColorClass}"><p>${timeDisplay}</p></div>`;
}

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

function getDragAfterGroupTab(container, x) {
    const draggableElements = [...container.querySelectorAll('.group-tab[draggable="true"]')];
    return draggableElements.reduce(
        (closest, child) => {
            if (child === draggedGroupTab) return closest;
            const box = child.getBoundingClientRect();
            const offset = x - box.left - box.width / 2;
            if (offset < 0 && offset > closest.offset) {
                return { offset, element: child };
            }
            return closest;
        },
        { offset: Number.NEGATIVE_INFINITY }
    ).element;
}

function renderGroupTabs() {
    const favoriteData = getFavoriteData();
    favoriteGroupTabsContainer.innerHTML = '';
    const fragment = document.createDocumentFragment();

    const allTab = document.createElement('div');
    allTab.className = `group-tab ${activeGroupId === 'all' ? 'active' : ''}`;
    allTab.textContent = t('all');
    allTab.dataset.groupId = 'all';
    allTab.addEventListener('click', () => {
        activeGroupId = 'all';
        displayFavoriteStations();
    });
    fragment.appendChild(allTab);

    const sortableTabsContainer = document.createElement('div');
    sortableTabsContainer.className = 'flex';
    sortableTabsContainer.addEventListener('dragover', e => {
        e.preventDefault();
        const afterElement = getDragAfterGroupTab(sortableTabsContainer, e.clientX);
        if (!draggedGroupTab) return;
        if (afterElement == null) {
            sortableTabsContainer.appendChild(draggedGroupTab);
        } else {
            sortableTabsContainer.insertBefore(draggedGroupTab, afterElement);
        }
    });

    favoriteData.groups.forEach(group => {
        const groupTab = document.createElement('div');
        groupTab.className = `group-tab ${activeGroupId === group.id ? 'active' : ''}`;
        groupTab.textContent = group.name;
        groupTab.dataset.groupId = group.id;
        groupTab.draggable = true;
        groupTab.addEventListener('click', () => {
            if (draggedGroupTab) return;
            activeGroupId = group.id;
            displayFavoriteStations();
        });
        groupTab.addEventListener('dragstart', function () {
            draggedGroupTab = this;
            setTimeout(() => {
                this.style.opacity = '0.5';
            }, 0);
        });
        groupTab.addEventListener('dragend', function () {
            this.style.opacity = '1';
            draggedGroupTab = null;
        });
        sortableTabsContainer.appendChild(groupTab);
    });

    sortableTabsContainer.addEventListener('drop', e => {
        e.preventDefault();
        if (!draggedGroupTab) return;
        const newOrderedIds = [...sortableTabsContainer.querySelectorAll('.group-tab[draggable="true"]')].map(
            tab => tab.dataset.groupId
        );
        const orderedGroups = [];
        newOrderedIds.forEach(id => {
            const group = favoriteData.groups.find(g => g.id === id);
            if (group) orderedGroups.push(group);
        });
        favoriteData.groups = orderedGroups;
        saveFavorites();
        displayFavoriteStations();
    });
    fragment.appendChild(sortableTabsContainer);

    const manageTab = document.createElement('div');
    manageTab.className = 'group-tab manage-btn';
    manageTab.innerHTML = `<span class="material-icons-outlined text-lg align-middle">tune</span>`;
    manageTab.addEventListener('click', () => {
        renderManageGroupList();
        manageGroupsModal.classList.add('show');
    });
    fragment.appendChild(manageTab);

    favoriteGroupTabsContainer.appendChild(fragment);
}

function getDragAfterElement(container, y) {
    const draggableElements = [...container.querySelectorAll('.favorite-card-item:not(.placeholder)')];
    return draggableElements.reduce(
        (closest, child) => {
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            if (offset < 0 && offset > closest.offset) {
                return { offset, element: child };
            }
            return closest;
        },
        { offset: Number.NEGATIVE_INFINITY }
    ).element;
}

function handleTouchDragMove(e) {
    e.preventDefault();
    const touch = e.touches[0];
    const newTop = startTop + (touch.clientY - startYTouch);
    ghost.style.top = `${newTop}px`;
    const afterElement = getDragAfterElement(favoriteListContainer, touch.clientY);
    if (afterElement) {
        favoriteListContainer.insertBefore(placeholder, afterElement);
    } else {
        favoriteListContainer.appendChild(placeholder);
    }
}

function handleTouchDragEnd() {
    if (ghost) document.body.removeChild(ghost);
    if (placeholder) placeholder.classList.remove('placeholder');
    document.body.classList.remove('is-dragging-item');
    ghost = null;
    placeholder = null;
    isDraggingTouch = false;

    const favoriteData = getFavoriteData();
    const newOrderedElements = [...favoriteListContainer.querySelectorAll('.favorite-card-item')];
    const newOrderedIds = newOrderedElements.map(elem => {
        const { routeId, stationId, direction } = elem.dataset;
        return `${routeId}-${stationId}-${direction}`;
    });
    favoriteData.groupOrder[activeGroupId] = newOrderedIds;
    saveFavorites();
    document.removeEventListener('touchmove', handleTouchDragMove);
}

function handleTouchDragStart(e) {
    const touch = e.touches[0];
    isDraggingTouch = true;
    placeholder = this;
    ghost = placeholder.cloneNode(true);
    ghost.classList.add('dragging-ghost');
    document.body.appendChild(ghost);
    const rect = placeholder.getBoundingClientRect();
    startTop = rect.top;
    startYTouch = touch.clientY;
    ghost.style.width = `${rect.width}px`;
    ghost.style.top = `${startTop}px`;
    ghost.style.left = `${rect.left}px`;
    placeholder.classList.add('placeholder');
    document.body.classList.add('is-dragging-item');
    document.addEventListener('touchmove', handleTouchDragMove, { passive: false });
    document.addEventListener('touchend', handleTouchDragEnd, { once: true });
}

function addFavoriteCardEventListeners() {
    const favoriteData = getFavoriteData();
    favoriteListContainer.querySelectorAll('.favorite-card-item').forEach(card => {
        const { routeId, stationId, direction } = card.dataset;
        const favData = favoriteData.favorites.find(
            f => String(f.routeId) === String(routeId) && String(f.stationId) === String(stationId) && String(f.direction) === String(direction)
        );
        if (!favData) return;

        const dragHandle = card.querySelector('.drag-handle');
        let favLongPressTimer;

        card.addEventListener('click', e => {
            if (e.target.closest('.drag-handle')) return;
            if (isDraggingTouch) return;
            navigateTo(
                getRouteUrl(favData.routeId, {
                    direction: favData.direction,
                    stationId: favData.stationId,
                }),
                { state: { name: favData.routeName } }
            );
        });

        const tapArea = card.querySelector('.card-tap-area');
        tapArea.addEventListener('contextmenu', e => {
            e.preventDefault();
            showFavoriteButton(favData, e.clientX, e.clientY);
        });
        tapArea.addEventListener(
            'touchstart',
            e => {
                favLongPressTimer = setTimeout(() => {
                    showFavoriteButton(favData, e.touches[0].clientX, e.touches[0].clientY);
                    favLongPressTimer = null;
                }, 700);
            },
            { passive: true }
        );
        tapArea.addEventListener('touchmove', () => clearTimeout(favLongPressTimer));
        tapArea.addEventListener('touchend', () => clearTimeout(favLongPressTimer));
        tapArea.addEventListener('touchcancel', () => clearTimeout(favLongPressTimer));

        dragHandle.addEventListener('touchstart', handleTouchDragStart.bind(card));
    });
}

async function refreshFavoriteTimes() {
    const timeDisplayDivs = document.querySelectorAll('.favorite-time-display');
    if (timeDisplayDivs.length === 0) return;

    const routeIdsToFetch = new Set();
    const uniqueQueries = new Map();
    timeDisplayDivs.forEach(div => {
        const { routeId, direction } = div.dataset;
        routeIdsToFetch.add(routeId);
        const apiDirection = direction == '1' ? 0 : 1;
        const queryKey = `${routeId}-${apiDirection}`;
        if (!uniqueQueries.has(queryKey)) {
            uniqueQueries.set(queryKey, { id: String(routeId), direction: apiDirection });
        }
    });
    if (routeIdsToFetch.size === 0) return;

    const routeDataMap = new Map();
    // Official iBus+ CustomEstimateTime backend returns stale cache for 2nd+ items in a single POST array;
    // send one single-item request per unique (routeId, direction) in parallel.
    const queryList = Array.from(uniqueQueries.values());
    const results = await Promise.allSettled(
        queryList.map(q => fetchCustomEstimates([q], q.id))
    );
    results.forEach(result => {
        if (result.status === 'fulfilled' && result.value?.data) {
            const parsed = ApiParser.parseEstimates(result.value.data);
            parsed.forEach(est => {
                const key = String(est.routeId);
                if (!routeDataMap.has(key)) routeDataMap.set(key, []);
                routeDataMap.get(key).push(est);
            });
        }
    });

    timeDisplayDivs.forEach(div => {
        const { routeId, stationId, stationName, direction } = div.dataset;
        const estimates = routeDataMap.get(String(routeId));
        let timeHtml = createTimePillHtml(null);
        if (estimates) {
            const apiDirection = direction == '1' ? 0 : 1;
            const sameDir = estimates.filter(e => e.direction === apiDirection);
            const estimate =
                sameDir.find(e => String(e.stopId) === String(stationId)) ||
                sameDir.find(e => e.stationId && String(e.stationId) === String(stationId)) ||
                (stationName ? sameDir.find(e => e.stopName === stationName) : null);
            timeHtml = createTimePillHtml(estimate);
        }
        div.innerHTML = timeHtml;
    });
}

async function displayFavoriteStations() {
    const favoriteData = loadFavorites();
    renderGroupTabs();
    favoriteListContainer.innerHTML = '';

    let stationsToDisplay =
        activeGroupId === 'all'
            ? [...favoriteData.favorites]
            : favoriteData.favorites.filter(fav => fav.groupId === activeGroupId);

    const order = favoriteData.groupOrder[activeGroupId] || [];
    const stationMap = new Map(stationsToDisplay.map(f => [`${f.routeId}-${f.stationId}-${f.direction}`, f]));
    const sortedStations = order.map(id => stationMap.get(id)).filter(Boolean);
    const orderedIdsSet = new Set(order);
    const stationsNotInOrder = stationsToDisplay.filter(
        f => !orderedIdsSet.has(`${f.routeId}-${f.stationId}-${f.direction}`)
    );
    stationsToDisplay = [...sortedStations, ...stationsNotInOrder];

    if (favoriteData.favorites.length === 0 || stationsToDisplay.length === 0) {
        noFavoritesMessage.classList.remove('hidden');
        return;
    }

    noFavoritesMessage.classList.add('hidden');
    stationsToDisplay.forEach(fav => {
        const favCard = document.createElement('div');
        favCard.className = 'favorite-card-item bg-white rounded-lg shadow-md';
        favCard.dataset.routeId = fav.routeId;
        favCard.dataset.stationId = fav.stationId;
        favCard.dataset.direction = fav.direction;
        const directionText = fav.destination
            ? `${t('goDirection')} ${fav.destination}`
            : `${fav.direction}`;
        favCard.innerHTML = `
            <div class="favorite-card-content">
                <div class="drag-handle">
                    <span class="material-icons-outlined">drag_indicator</span>
                </div>
                <div class="flex-grow ml-2 card-tap-area">
                    <h3 class="font-bold text-md text-slate-800">${fav.routeName}</h3>
                    <p class="text-sm text-slate-600">${fav.stationName}</p>
                    <p class="text-xs text-slate-400 mt-1">${directionText}</p>
                </div>
                <div class="favorite-time-display flex-shrink-0 w-28 text-right"
                    data-route-id="${fav.routeId}"
                    data-station-id="${fav.stationId}"
                    data-station-name="${(fav.stationName || '').replace(/"/g, '&quot;')}"
                    data-direction="${fav.direction}">
                    <div class="loading-spinner h-6 w-6 border-2 ml-auto"></div>
                </div>
            </div>
        `;
        favoriteListContainer.appendChild(favCard);
    });

    addFavoriteCardEventListeners();
    await refreshFavoriteTimes();
}

/* Group Management Modal */
const getDragAfterGroupItem = (container, y) => {
    const draggableElements = [...container.querySelectorAll('.manage-group-item:not(.group-placeholder)')];
    return draggableElements.reduce(
        (closest, child) => {
            if (child === groupPlaceholder) return closest;
            const box = child.getBoundingClientRect();
            const offset = y - box.top - box.height / 2;
            if (offset < 0 && offset > closest.offset) {
                return { offset, element: child };
            }
            return closest;
        },
        { offset: Number.NEGATIVE_INFINITY }
    ).element;
};

function handleGroupTouchDragMove(e) {
    e.preventDefault();
    const touch = e.touches[0];
    const newTop = startTopGroup + (touch.clientY - startYGroupTouch);
    if (groupGhost) groupGhost.style.top = `${newTop}px`;
    const afterElement = getDragAfterGroupItem(manageGroupsModalBody, touch.clientY);
    if (afterElement) {
        manageGroupsModalBody.insertBefore(groupPlaceholder, afterElement);
    } else {
        manageGroupsModalBody.appendChild(groupPlaceholder);
    }
}

function handleGroupTouchDragEnd() {
    if (groupGhost) document.body.removeChild(groupGhost);
    if (groupPlaceholder) groupPlaceholder.classList.remove('group-placeholder');
    document.body.classList.remove('is-dragging-item');
    groupGhost = null;
    groupPlaceholder = null;
    const favoriteData = getFavoriteData();
    const newOrderedElements = [...manageGroupsModalBody.querySelectorAll('.manage-group-item')];
    const newOrderedIds = newOrderedElements.map(elem => elem.dataset.groupId);
    favoriteData.groups.sort((a, b) => newOrderedIds.indexOf(a.id) - newOrderedIds.indexOf(b.id));
    saveFavorites();
    document.removeEventListener('touchmove', handleGroupTouchDragMove);
}

function handleGroupTouchDragStart(e) {
    const touch = e.touches[0];
    groupPlaceholder = this;
    groupGhost = groupPlaceholder.cloneNode(true);
    groupGhost.classList.add('dragging-ghost');
    document.body.appendChild(groupGhost);
    const rect = groupPlaceholder.getBoundingClientRect();
    startTopGroup = rect.top;
    startYGroupTouch = touch.clientY;
    groupGhost.style.width = `${rect.width}px`;
    groupGhost.style.top = `${startTopGroup}px`;
    groupGhost.style.left = `${rect.left}px`;
    groupPlaceholder.classList.add('group-placeholder');
    document.body.classList.add('is-dragging-item');
    document.addEventListener('touchmove', handleGroupTouchDragMove, { passive: false });
    document.addEventListener('touchend', handleGroupTouchDragEnd, { once: true });
}

function handleManageGroupsDragOver(e) {
    e.preventDefault();
    if (!draggedGroupItem) return;
    const afterElement = getDragAfterGroupItem(manageGroupsModalBody, e.clientY);
    if (afterElement) {
        manageGroupsModalBody.insertBefore(draggedGroupItem, afterElement);
    } else {
        manageGroupsModalBody.appendChild(draggedGroupItem);
    }
}

function handleManageGroupsDrop(e) {
    e.preventDefault();
    if (!draggedGroupItem) return;
    const favoriteData = getFavoriteData();
    const newOrderedElements = [...manageGroupsModalBody.querySelectorAll('.manage-group-item')];
    const newOrderedIds = newOrderedElements.map(elem => elem.dataset.groupId);
    favoriteData.groups.sort((a, b) => newOrderedIds.indexOf(a.id) - newOrderedIds.indexOf(b.id));
    saveFavorites();
}

async function addNewGroup() {
    const name = await customPrompt(t('addNewGroup'), t('enterNewGroupName'));
    if (name && name.trim()) {
        const favoriteData = getFavoriteData();
        const trimmed = name.trim();
        if (favoriteData.groups.some(g => g.id !== 'all' && g.name.toLowerCase() === trimmed.toLowerCase())) {
            showToast(t('groupNameExists'), 'warning');
            return;
        }
        favoriteData.groups.push({ id: Date.now().toString(), name: trimmed, isDefault: false });
        saveFavorites();
        renderManageGroupList();
    }
}

async function renameGroup(groupId, currentName) {
    const newName = await customPrompt(t('enterRename'), '', currentName);
    if (newName && newName.trim() && newName.trim() !== currentName) {
        const favoriteData = getFavoriteData();
        const trimmed = newName.trim();
        if (favoriteData.groups.some(g => g.id !== 'all' && g.name.toLowerCase() === trimmed.toLowerCase() && g.id !== groupId)) {
            showToast(t('groupNameExists'), 'warning');
            return;
        }
        const group = favoriteData.groups.find(g => g.id === groupId);
        if (group) {
            group.name = trimmed;
            saveFavorites();
            renderManageGroupList();
        }
    }
}

async function deleteGroup(groupId) {
    if (groupId === 'all') return;
    const confirmed = await customConfirm(t('deleteGroupConfirm'), '');
    if (confirmed) {
        const favoriteData = getFavoriteData();
        favoriteData.groups = favoriteData.groups.filter(g => g.id !== groupId);
        favoriteData.favorites = favoriteData.favorites.filter(f => f.groupId !== groupId);
        if (activeGroupId === groupId) activeGroupId = 'all';
        saveFavorites();
        renderManageGroupList();
    }
}

function renderManageGroupList() {
    const favoriteData = getFavoriteData();
    manageGroupsModalBody.innerHTML = '';
    manageGroupsModalBody.removeEventListener('dragover', handleManageGroupsDragOver);
    manageGroupsModalBody.removeEventListener('drop', handleManageGroupsDrop);

    favoriteData.groups
        .filter(g => g.id !== 'all')
        .forEach(group => {
            const groupItem = document.createElement('div');
            groupItem.className = 'manage-group-item flex items-center justify-between p-2 bg-slate-100 dark:bg-slate-700 rounded-lg';
            groupItem.draggable = true;
            groupItem.dataset.groupId = group.id;

            const dragArea = document.createElement('div');
            dragArea.className = 'flex items-center group-drag-handle cursor-grab flex-grow';
            dragArea.innerHTML = `
                <span class="material-icons-outlined mr-2 text-slate-500 touch-none">drag_indicator</span>
                <span class="font-medium">${group.name}</span>
            `;
            groupItem.appendChild(dragArea);

            const controls = document.createElement('div');
            controls.className = 'flex items-center space-x-2';
            const renameBtn = document.createElement('button');
            renameBtn.className = 'p-1 rounded-full hover:bg-slate-300 dark:hover:bg-slate-600';
            renameBtn.innerHTML = `<span class="material-icons-outlined text-lg">edit</span>`;
            renameBtn.addEventListener('click', () => renameGroup(group.id, group.name));
            controls.appendChild(renameBtn);

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'p-1 rounded-full hover:bg-slate-300 dark:hover:bg-slate-600';
            deleteBtn.innerHTML = `<span class="material-icons-outlined text-lg text-red-500">delete_outline</span>`;
            deleteBtn.addEventListener('click', () => deleteGroup(group.id));
            controls.appendChild(deleteBtn);
            groupItem.appendChild(controls);

            groupItem.addEventListener('dragstart', e => {
                draggedGroupItem = e.target.closest('.manage-group-item');
                setTimeout(() => {
                    if (draggedGroupItem) draggedGroupItem.style.opacity = '0.5';
                }, 0);
            });
            groupItem.addEventListener('dragend', () => {
                if (draggedGroupItem) draggedGroupItem.style.opacity = '1';
                draggedGroupItem = null;
            });
            dragArea.addEventListener('touchstart', handleGroupTouchDragStart.bind(groupItem));

            manageGroupsModalBody.appendChild(groupItem);
        });

    manageGroupsModalBody.addEventListener('dragover', handleManageGroupsDragOver);
    manageGroupsModalBody.addEventListener('drop', handleManageGroupsDrop);
}

let favoritesInitialized = false;
let isFavoritesActive = false;

export function initFavoritesPage() {
    if (favoritesInitialized) return;
    favoritesInitialized = true;

    favoritePage = document.getElementById('favoriteStationsPage');
    favoriteListContainer = document.getElementById('favoriteListContainer');
    noFavoritesMessage = document.getElementById('noFavoritesMessage');
    favoriteGroupTabsContainer = document.getElementById('favoriteGroupTabsContainer');
    favoriteActionButton = document.getElementById('favoriteActionButton');
    favoriteActionIcon = document.getElementById('favoriteActionIcon');
    favoriteActionText = document.getElementById('favoriteActionText');
    manageGroupsModal = document.getElementById('manageGroupsModal');
    manageGroupsModalBody = document.getElementById('manageGroupsModalBody');
    closeManageGroupsModal = document.getElementById('closeManageGroupsModal');
    addNewGroupBtn = document.getElementById('addNewGroupBtn');

    favoriteActionButton.addEventListener('click', () => {
        if (!isFavoritesActive) return;
        if (currentStationContext) {
            removeFavorite(currentStationContext);
            hideFavoriteButton();
            displayFavoriteStations();
        }
    });

    document.addEventListener('click', e => {
        if (!isFavoritesActive) return;
        if (!favoriteActionButton.contains(e.target) && favoriteActionButton.classList.contains('show')) {
            hideFavoriteButton();
        }
    });

    closeManageGroupsModal.addEventListener('click', () => {
        manageGroupsModal.classList.remove('show');
        displayFavoriteStations();
    });
    addNewGroupBtn.addEventListener('click', addNewGroup);

    // 左右滑動切換分組
    let favTouchStartX = 0;
    let favTouchStartY = 0;
    let favTouchEndX = 0;
    let favTouchEndY = 0;

    favoritePage.addEventListener(
        'touchstart',
        e => {
            if (e.target.closest('.drag-handle') || e.target.closest('.group-tab')) return;
            favTouchStartX = e.changedTouches[0].screenX;
            favTouchStartY = e.changedTouches[0].screenY;
        },
        { passive: true }
    );

    favoritePage.addEventListener(
        'touchend',
        e => {
            if (e.target.closest('.drag-handle') || e.target.closest('.group-tab')) return;
            favTouchEndX = e.changedTouches[0].screenX;
            favTouchEndY = e.changedTouches[0].screenY;

            const swipeThreshold = 50;
            if (favTouchEndX === 0 || favTouchEndY === 0) return;
            const diffX = favTouchEndX - favTouchStartX;
            const diffY = favTouchEndY - favTouchStartY;
            if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > swipeThreshold) {
                const favoriteData = getFavoriteData();
                const groupTabsIds = ['all', ...favoriteData.groups.map(g => g.id)];
                const currentGroupIndex = groupTabsIds.indexOf(activeGroupId);
                if (currentGroupIndex !== -1) {
                    const nextGroupIndex =
                        diffX < 0
                            ? (currentGroupIndex + 1) % groupTabsIds.length
                            : (currentGroupIndex - 1 + groupTabsIds.length) % groupTabsIds.length;
                    activeGroupId = groupTabsIds[nextGroupIndex];
                    displayFavoriteStations();
                }
            }
            favTouchStartX = favTouchStartY = favTouchEndX = favTouchEndY = 0;
        },
        { passive: true }
    );
}

export function activateFavoritesPage() {
    initFavoritesPage();
    isFavoritesActive = true;
    loadFavorites();
    displayFavoriteStations();
    if (favoriteUpdateInterval) clearInterval(favoriteUpdateInterval);
    favoriteUpdateInterval = setInterval(() => {
        if (isFavoritesActive) refreshFavoriteTimes();
    }, 30000);
}

export function deactivateFavoritesPage() {
    isFavoritesActive = false;
    if (favoriteUpdateInterval) {
        clearInterval(favoriteUpdateInterval);
        favoriteUpdateInterval = null;
    }
    if (favoriteActionButton) hideFavoriteButton();
    if (manageGroupsModal) manageGroupsModal.classList.remove('show');
}
