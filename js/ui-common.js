import { PAGE_URLS } from './config.js';
import { applyTranslations, getCurrentLang, t, translations } from './i18n.js';
import { navigateTo } from './router.js';

const MARQUEE_SPEED_PPS = 50;

export function initViewportHeight() {
    const setViewportHeight = () => {
        const vh = window.innerHeight * 0.01;
        document.documentElement.style.setProperty('--vh', `${vh}px`);
    };
    setViewportHeight();
    window.addEventListener('resize', setViewportHeight);
    window.addEventListener('orientationchange', setViewportHeight);
}

export function applyInitialTheme() {
    const isDarkMode = localStorage.getItem('darkMode') === 'true';
    if (isDarkMode) {
        document.body.classList.add('dark-mode');
    } else {
        document.body.classList.remove('dark-mode');
    }
    return isDarkMode;
}

/**
 * 動態渲染共用底部導覽列與 Toast 容器
 * @param {'home'|'dynamic'|'favoriteStations'|'lrt'|'settings'} activeKey
 */
export function renderMainNav(activeKey) {
    let toastContainer = document.getElementById('toastContainer');
    if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'toastContainer';
        toastContainer.className = 'fixed bottom-20 left-1/2 -translate-x-1/2 z-[2000] flex flex-col items-center space-y-2';
        document.body.appendChild(toastContainer);
    }

    let mainNav = document.getElementById('mainNav');
    if (!mainNav) {
        mainNav = document.createElement('div');
        mainNav.id = 'mainNav';
        document.body.appendChild(mainNav);
    }

    const navItems = [
        { id: 'navHome', page: 'home', icon: 'home', i18n: 'navHome', url: PAGE_URLS.home },
        { id: 'navDynamic', page: 'dynamic', icon: 'directions_bus', i18n: 'navDynamic', url: PAGE_URLS.dynamic },
        { id: 'navFavorites', page: 'favoriteStations', icon: 'favorite', i18n: 'navFavorites', url: PAGE_URLS.favoriteStations },
        { id: 'navSettings', page: 'settings', icon: 'settings', i18n: 'navSettings', url: PAGE_URLS.settings },
    ];

    mainNav.innerHTML = navItems
        .map(
            item => `
        <button id="${item.id}" data-page="${item.page}" class="${item.page === activeKey ? 'active-nav' : ''}">
            <span class="material-icons-outlined">${item.icon}</span>
            <span data-i18n="${item.i18n}">${t(item.i18n)}</span>
        </button>`
        )
        .join('');

    mainNav.dataset.activeKey = activeKey;

    if (!mainNav.dataset.bound) {
        mainNav.dataset.bound = 'true';
        mainNav.addEventListener('click', e => {
            const button = e.target.closest('button');
            if (!button) return;
            const page = button.dataset.page;
            const target = navItems.find(n => n.page === page);
            if (!target) return;

            const currentActive = mainNav.dataset.activeKey;
            const isOnRoutePage = window.location.pathname.startsWith('/route');

            // 點擊首頁時設定一次性旗標，避免被 defaultStartPage 重導
            if (page === 'home') {
                sessionStorage.setItem('manualHomeNav', 'true');
            }

            // 如果已在搜尋頁且再點「動態」，重置搜尋；若在路線詳情頁點「動態」，返回搜尋頁
            if (page === 'dynamic' && currentActive === 'dynamic' && !isOnRoutePage) {
                window.dispatchEvent(new CustomEvent('nav:reset-search'));
                return;
            }

            // 已在目標頁面則不重複導覽
            if (page === currentActive && !isOnRoutePage) {
                return;
            }

            navigateTo(target.url);
        });
    }
}

export function updateNavHighlight(activeKey) {
    const mainNav = document.getElementById('mainNav');
    if (mainNav) {
        mainNav.dataset.activeKey = activeKey;
    }
    document.querySelectorAll('#mainNav button').forEach(btn => {
        btn.classList.toggle('active-nav', btn.dataset.page === activeKey);
    });
}

export function showToast(message, type = 'info', duration = 3000) {
    let toastContainer = document.getElementById('toastContainer');
    if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'toastContainer';
        toastContainer.className = 'fixed bottom-20 left-1/2 -translate-x-1/2 z-[2000] flex flex-col items-center space-y-2';
        document.body.appendChild(toastContainer);
    }

    const toast = document.createElement('div');
    let bgColor, textColor, icon;

    switch (type) {
        case 'error':
            bgColor = 'bg-red-500 dark:bg-red-700';
            textColor = 'text-white';
            icon = 'error_outline';
            break;
        case 'warning':
            bgColor = 'bg-yellow-500 dark:bg-yellow-600';
            textColor = 'text-white dark:text-slate-900';
            icon = 'warning_amber';
            break;
        default:
            bgColor = 'bg-slate-700 dark:bg-slate-200';
            textColor = 'text-white dark:text-slate-800';
            icon = 'info_outline';
            break;
    }

    toast.className = `flex items-center gap-3 w-auto max-w-sm p-3 rounded-lg shadow-lg pointer-events-auto transition-all duration-300 transform translate-y-4 opacity-0 ${bgColor} ${textColor}`;
    toast.innerHTML = `
        <span class="material-icons-outlined">${icon}</span>
        <p class="text-sm font-medium">${message}</p>
    `;

    toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.classList.remove('translate-y-4', 'opacity-0');
    }, 10);

    setTimeout(() => {
        toast.classList.add('opacity-0');
        toast.addEventListener('transitionend', () => toast.remove(), { once: true });
    }, duration);
}

function ensureCustomModals() {
    if (!document.getElementById('customPromptModal')) {
        const promptDiv = document.createElement('div');
        promptDiv.id = 'customPromptModal';
        promptDiv.className = 'custom-modal';
        promptDiv.innerHTML = `
            <div class="custom-modal-content">
                <h3 id="customPromptTitle" class="text-lg font-bold mb-2 text-slate-800"></h3>
                <p id="customPromptMessage" class="text-slate-700 mb-4"></p>
                <input type="text" id="customPromptInput" class="custom-modal-input" />
                <div class="custom-modal-buttons">
                    <button id="customPromptCancelBtn" class="btn-secondary" data-i18n="cancel">${t('cancel')}</button>
                    <button id="customPromptConfirmBtn" class="btn-primary" data-i18n="confirm">${t('confirm')}</button>
                </div>
            </div>
        `;
        document.body.appendChild(promptDiv);
    }

    if (!document.getElementById('customConfirmModal')) {
        const confirmDiv = document.createElement('div');
        confirmDiv.id = 'customConfirmModal';
        confirmDiv.className = 'custom-modal';
        confirmDiv.innerHTML = `
            <div class="custom-modal-content">
                <h3 id="customConfirmTitle" class="text-lg font-bold mb-2 text-slate-800"></h3>
                <p id="customConfirmMessage" class="text-slate-700 mb-4"></p>
                <div class="custom-modal-buttons">
                    <button id="customConfirmCancelBtn" class="btn-secondary" data-i18n="cancel">${t('cancel')}</button>
                    <button id="customConfirmConfirmBtn" class="btn-primary" data-i18n="confirm">${t('confirm')}</button>
                </div>
            </div>
        `;
        document.body.appendChild(confirmDiv);
    }
}

export function customPrompt(title, message, defaultValue = '') {
    ensureCustomModals();
    const modal = document.getElementById('customPromptModal');
    const titleEl = document.getElementById('customPromptTitle');
    const msgEl = document.getElementById('customPromptMessage');
    const inputEl = document.getElementById('customPromptInput');
    const confirmBtn = document.getElementById('customPromptConfirmBtn');
    const cancelBtn = document.getElementById('customPromptCancelBtn');

    confirmBtn.textContent = t('confirm');
    cancelBtn.textContent = t('cancel');
    titleEl.textContent = title;
    msgEl.textContent = message;
    inputEl.value = defaultValue;
    modal.classList.add('show');
    inputEl.focus();

    return new Promise(resolve => {
        const cleanup = result => {
            modal.classList.remove('show');
            confirmBtn.removeEventListener('click', handleConfirm);
            cancelBtn.removeEventListener('click', handleCancel);
            inputEl.removeEventListener('keydown', handleKeyDown);
            resolve(result);
        };
        const handleConfirm = () => cleanup(inputEl.value);
        const handleCancel = () => cleanup(null);
        const handleKeyDown = e => {
            if (e.key === 'Enter') handleConfirm();
            else if (e.key === 'Escape') handleCancel();
        };
        confirmBtn.addEventListener('click', handleConfirm);
        cancelBtn.addEventListener('click', handleCancel);
        inputEl.addEventListener('keydown', handleKeyDown);
    });
}

export function customConfirm(title, message) {
    ensureCustomModals();
    const modal = document.getElementById('customConfirmModal');
    const titleEl = document.getElementById('customConfirmTitle');
    const msgEl = document.getElementById('customConfirmMessage');
    const confirmBtn = document.getElementById('customConfirmConfirmBtn');
    const cancelBtn = document.getElementById('customConfirmCancelBtn');

    confirmBtn.textContent = t('confirm');
    cancelBtn.textContent = t('cancel');
    titleEl.textContent = title;
    msgEl.textContent = message;
    modal.classList.add('show');

    return new Promise(resolve => {
        const cleanup = result => {
            modal.classList.remove('show');
            confirmBtn.removeEventListener('click', handleConfirm);
            cancelBtn.removeEventListener('click', handleCancel);
            resolve(result);
        };
        const handleConfirm = () => cleanup(true);
        const handleCancel = () => cleanup(false);
        confirmBtn.addEventListener('click', handleConfirm);
        cancelBtn.addEventListener('click', handleCancel);
    });
}

/**
 * 啟動動畫：每個瀏覽器工作階段最多播放一次（透過 sessionStorage 控制）
 */
export function initSplashScreen(onReadyPromise) {
    const splashScreen = document.getElementById('splashScreen');
    if (!splashScreen) return;

    const isUserEnabled = localStorage.getItem('splashScreenEnabled') !== 'false';
    const alreadyShown = sessionStorage.getItem('splashShown') === 'true';

    if (!isUserEnabled || alreadyShown) {
        splashScreen.remove();
        return;
    }

    sessionStorage.setItem('splashShown', 'true');

    const startIconPhysics = () => {
        const container = document.getElementById('icons-container');
        if (!container) return;
        const iconNames = [
            'directions_bus', 'commute', 'map', 'pin_drop', 'explore', 'rocket_launch',
            'favorite', 'star', 'settings', 'place', 'local_shipping', 'emoji_transportation',
            'route', 'navigation', 'trip_origin'
        ];
        const numIcons = 200;
        const icons = [];
        const gravity = 0.2;
        const initialUpwardVelocity = -13;

        for (let i = 0; i < numIcons; i++) {
            const element = document.createElement('span');
            element.classList.add('material-icons', 'spray-icon');
            element.textContent = iconNames[Math.floor(Math.random() * iconNames.length)];
            const size = Math.random() * 22 + 18;
            element.style.fontSize = `${size}px`;
            element.style.color = `hsl(${Math.random() * 360}, 70%, 65%)`;
            container.appendChild(element);
            icons.push({
                element,
                x: 0,
                y: 0,
                vx: (Math.random() - 0.5) * 18,
                vy: initialUpwardVelocity * (Math.random() * 0.5 + 0.8),
            });
        }

        const update = () => {
            const killMargin = 100;
            const killZone = {
                top: -window.innerHeight / 2 - killMargin,
                right: window.innerWidth / 2 + killMargin,
                bottom: window.innerHeight / 2 + killMargin,
                left: -window.innerWidth / 2 - killMargin,
            };
            for (let i = icons.length - 1; i >= 0; i--) {
                const icon = icons[i];
                icon.vy += gravity;
                icon.x += icon.vx;
                icon.y += icon.vy;
                if (
                    icon.x < killZone.left ||
                    icon.x > killZone.right ||
                    icon.y < killZone.top ||
                    icon.y > killZone.bottom
                ) {
                    if (icon.element) icon.element.remove();
                    icons.splice(i, 1);
                } else {
                    icon.element.style.transform = `translate(${icon.x}px, ${icon.y}px)`;
                }
            }
            if (icons.length > 0) {
                requestAnimationFrame(update);
            }
        };
        update();
    };

    setTimeout(startIconPhysics, 100);

    const dismissSplash = () => {
        if (splashScreen) {
            splashScreen.style.transition = 'opacity 0.4s ease-out';
            splashScreen.style.opacity = '0';
            splashScreen.addEventListener('transitionend', () => splashScreen.remove(), { once: true });
        }
    };

    Promise.resolve(onReadyPromise).finally(() => {
        setTimeout(dismissSplash, 500);
    });
}

/* Marquee helpers */
const getMarqueeSyncDelay = (contentEl, wasOverflowing) => {
    const currentCard = contentEl.closest('.bus-card');
    if (!currentCard) return '0s';
    let referenceEl = null;

    if (wasOverflowing) {
        referenceEl = contentEl;
    }

    if (!referenceEl) {
        let prevCard = currentCard.previousElementSibling;
        while (prevCard) {
            const potentialRef = prevCard.querySelector('.marquee-text.is-overflowing > *');
            if (potentialRef) { referenceEl = potentialRef; break; }
            prevCard = prevCard.previousElementSibling;
        }
    }

    if (!referenceEl) {
        let nextCard = currentCard.nextElementSibling;
        while (nextCard) {
            const potentialRef = nextCard.querySelector('.marquee-text.is-overflowing > *');
            if (potentialRef) { referenceEl = potentialRef; break; }
            nextCard = nextCard.nextElementSibling;
        }
    }

    if (!referenceEl) return '0s';

    try {
        const animations = referenceEl.getAnimations();
        const marqueeAnimation = animations.find(anim => anim.animationName === 'marquee-scroll');
        if (!marqueeAnimation) return '0s';

        const timing = marqueeAnimation.effect.getComputedTiming();
        const duration = timing.duration;
        if (isNaN(duration) || duration === 0) return '0s';

        const progress = (marqueeAnimation.currentTime / duration) % 1;
        const newDuration = parseFloat(contentEl.style.animationDuration);

        return `-${progress * newDuration}s`;
    } catch {
        return '0s';
    }
};

export const checkMarquee = contentEl => {
    const marqueeText = contentEl.parentElement;
    const container = marqueeText.parentElement;
    const currentText = contentEl.textContent.trim();
    const wasOverflowing = marqueeText.classList.contains('is-overflowing');
    const currentLang = getCurrentLang();

    const forceScrollInEnglish = [
        translations.en.approaching,
        translations.en.arrivingSoon,
        translations.en.lastBusDeparted,
    ];
    const forceMarquee = currentLang === 'en' && forceScrollInEnglish.includes(currentText);
    const shouldMarquee = contentEl.scrollWidth > container.clientWidth || forceMarquee;

    if (shouldMarquee) {
        const duration = Math.max(2.5, Math.min(15, contentEl.scrollWidth / MARQUEE_SPEED_PPS));
        contentEl.style.animationDuration = `${duration}s`;

        const delay = getMarqueeSyncDelay(contentEl, wasOverflowing);
        contentEl.style.animationDelay = delay;

        marqueeText.classList.add('is-overflowing');
        if (!contentEl.querySelector('.marquee-inner')) {
            contentEl.innerHTML = `<span class="marquee-inner">${currentText}</span><span class="marquee-inner">${currentText}</span>`;
        }
    } else if (wasOverflowing) {
        marqueeText.classList.remove('is-overflowing');
        contentEl.innerHTML = currentText;
        contentEl.style.animationDuration = '';
        contentEl.style.animationDelay = '';
    }
};

export const scheduleMarqueeCheck = element => {
    if (!element) return;
    if (element._marqueeCheckId) cancelAnimationFrame(element._marqueeCheckId);
    element._marqueeCheckId = requestAnimationFrame(() => checkMarquee(element));
};

export function checkMarqueeOverflow(container, textElement, originalText) {
    if (!container || !textElement) return;
    const oldText = textElement.dataset.originalText;
    if (oldText === originalText && textElement.classList.contains('is-overflowing')) {
        return;
    }
    textElement.dataset.originalText = originalText;
    container.style.flexGrow = '1';
    textElement.classList.remove('is-overflowing');
    textElement.style.animation = 'none';
    textElement.textContent = originalText;
    requestAnimationFrame(() => {
        const containerWidth = container.clientWidth;
        const textWidth = textElement.scrollWidth;
        const isOverflowing = textWidth > containerWidth;
        if (isOverflowing) {
            const gap = '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
            const unitText = `${gap}${originalText}`;
            const fullMarqueeText = `${unitText}${unitText}`;
            textElement.innerHTML = fullMarqueeText;
            requestAnimationFrame(() => {
                const scrollWidth = textElement.scrollWidth / 2;
                const duration = scrollWidth / 40;
                textElement.style.animation = `marquee-scroll ${Math.max(8, duration)}s linear infinite`;
                textElement.classList.add('is-overflowing');
            });
        } else {
            container.style.flexGrow = '0';
            textElement.textContent = originalText;
            textElement.classList.remove('is-overflowing');
        }
    });
}

/**
 * 統一初始化每一頁的共用基礎設施
 */
export function initCommonPage(activeNavKey) {
    initViewportHeight();
    applyInitialTheme();
    renderMainNav(activeNavKey);
    applyTranslations();

    if ('serviceWorker' in navigator && !window._swRegistered) {
        window._swRegistered = true;
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/service-worker.js').catch(err => {
                console.warn('Service Worker registration failed:', err);
            });
        });
    }
}
