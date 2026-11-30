let favoriteData = { groups: [], favorites: [], groupOrder: { all: [] } };

export function loadFavorites() {
    try {
        const data = localStorage.getItem('favoriteData');
        if (data) {
            favoriteData = JSON.parse(data);
            if (!favoriteData.groups) favoriteData.groups = [];
            if (!favoriteData.favorites) favoriteData.favorites = [];
            if (!favoriteData.groupOrder) {
                favoriteData.groupOrder = {};
                favoriteData.groupOrder.all = favoriteData.favorites.map(
                    f => `${f.routeId}-${f.stationId}-${f.direction}`
                );
                favoriteData.groups.forEach(group => {
                    const groupId = group.id;
                    favoriteData.groupOrder[groupId] = favoriteData.favorites
                        .filter(f => f.groupId === groupId)
                        .map(f => `${f.routeId}-${f.stationId}-${f.direction}`);
                });
                saveFavorites();
            }
        } else {
            favoriteData = {
                groups: [],
                favorites: [],
                groupOrder: { all: [] },
            };
        }
    } catch (e) {
        console.error('Error loading favorites from localStorage:', e);
        favoriteData = {
            groups: [],
            favorites: [],
            groupOrder: { all: [] },
        };
    }
    return favoriteData;
}

export function getFavoriteData() {
    return favoriteData;
}

export function saveFavorites() {
    try {
        localStorage.setItem('favoriteData', JSON.stringify(favoriteData));
    } catch (e) {
        console.error('Error saving favorites to localStorage:', e);
    }
}

export function isFavorite(routeId, stationId, direction) {
    return favoriteData.favorites.some(
        fav =>
            Number(fav.routeId) === Number(routeId) &&
            String(fav.stationId) === String(stationId) &&
            Number(fav.direction) === Number(direction)
    );
}

export function addFavorite(stationData, groupId) {
    const { routeId, stationId, direction } = stationData;
    if (!isFavorite(routeId, stationId, direction)) {
        const newFavorite = { ...stationData, groupId };
        favoriteData.favorites.push(newFavorite);
        const favoriteId = `${newFavorite.routeId}-${newFavorite.stationId}-${newFavorite.direction}`;
        if (!favoriteData.groupOrder.all) favoriteData.groupOrder.all = [];
        favoriteData.groupOrder.all.push(favoriteId);
        if (groupId && !favoriteData.groupOrder[groupId]) {
            favoriteData.groupOrder[groupId] = [];
        }
        if (groupId) {
            favoriteData.groupOrder[groupId].push(favoriteId);
        }
        saveFavorites();
        return true;
    }
    return false;
}

export function removeFavorite(stationData) {
    const { routeId, stationId, direction } = stationData;
    const favoriteId = `${routeId}-${stationId}-${direction}`;
    const index = favoriteData.favorites.findIndex(
        fav =>
            Number(fav.routeId) === Number(routeId) &&
            String(fav.stationId) === String(stationId) &&
            Number(fav.direction) === Number(direction)
    );
    if (index > -1) {
        favoriteData.favorites.splice(index, 1);
        if (favoriteData.groupOrder) {
            Object.keys(favoriteData.groupOrder).forEach(key => {
                const orderIndex = favoriteData.groupOrder[key].indexOf(favoriteId);
                if (orderIndex > -1) {
                    favoriteData.groupOrder[key].splice(orderIndex, 1);
                }
            });
        }
        saveFavorites();
        return true;
    }
    return false;
}

export function createGroup(name) {
    const trimmedName = (name || '').trim();
    if (!trimmedName) return { ok: false, reason: 'empty' };
    if (favoriteData.groups.some(g => g.name === trimmedName)) {
        return { ok: false, reason: 'exists' };
    }
    const newGroup = { id: `group_${Date.now()}`, name: trimmedName };
    favoriteData.groups.push(newGroup);
    favoriteData.groupOrder[newGroup.id] = [];
    saveFavorites();
    return { ok: true, group: newGroup };
}

export function renameGroupById(groupId, newName) {
    const trimmedName = (newName || '').trim();
    if (!trimmedName) return { ok: false, reason: 'empty' };
    if (favoriteData.groups.some(g => g.name === trimmedName && g.id !== groupId)) {
        return { ok: false, reason: 'exists' };
    }
    const group = favoriteData.groups.find(g => g.id === groupId);
    if (!group) return { ok: false, reason: 'not_found' };
    group.name = trimmedName;
    saveFavorites();
    return { ok: true, group };
}

export function deleteGroupById(groupId) {
    const favoritesToRemove = favoriteData.favorites
        .filter(f => f.groupId === groupId)
        .map(f => `${f.routeId}-${f.stationId}-${f.direction}`);

    favoriteData.groups = favoriteData.groups.filter(g => g.id !== groupId);
    favoriteData.favorites = favoriteData.favorites.filter(f => f.groupId !== groupId);
    if (favoriteData.groupOrder) {
        delete favoriteData.groupOrder[groupId];
        if (favoriteData.groupOrder.all) {
            favoriteData.groupOrder.all = favoriteData.groupOrder.all.filter(
                id => !favoritesToRemove.includes(id)
            );
        }
    }
    saveFavorites();
}
