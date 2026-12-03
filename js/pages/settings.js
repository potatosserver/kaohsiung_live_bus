import { applyTranslations, getCurrentLang, setCurrentLang } from '../i18n.js';

let settingsInitialized = false;
let darkModeToggle;
let splashScreenToggle;
let mapDisplayToggle;
let defaultStartPageSelect;
let updateIntervalSelect;
let languageSelect;

function syncSettingsUI() {
    if (!darkModeToggle) return;
    darkModeToggle.checked = localStorage.getItem('darkMode') === 'true';
    splashScreenToggle.checked = localStorage.getItem('splashScreenEnabled') !== 'false';
    mapDisplayToggle.checked = localStorage.getItem('mapDisplayEnabled') !== 'false';
    const savedStartPage = localStorage.getItem('defaultStartPage') || 'home';
    defaultStartPageSelect.value = savedStartPage === 'lrt' ? 'home' : savedStartPage;
    updateIntervalSelect.value = String(parseInt(localStorage.getItem('updateInterval'), 10) || 20);
    languageSelect.value = getCurrentLang();
}

export function initSettingsPage() {
    if (settingsInitialized) return;
    settingsInitialized = true;

    darkModeToggle = document.getElementById('darkModeToggle');
    splashScreenToggle = document.getElementById('splashScreenToggle');
    mapDisplayToggle = document.getElementById('mapDisplayToggle');
    defaultStartPageSelect = document.getElementById('defaultStartPageSelect');
    updateIntervalSelect = document.getElementById('updateIntervalSelect');
    languageSelect = document.getElementById('languageSelect');

    syncSettingsUI();

    darkModeToggle.addEventListener('change', () => {
        if (darkModeToggle.checked) {
            document.body.classList.add('dark-mode');
            localStorage.setItem('darkMode', 'true');
        } else {
            document.body.classList.remove('dark-mode');
            localStorage.setItem('darkMode', 'false');
        }
    });

    splashScreenToggle.addEventListener('change', () => {
        localStorage.setItem('splashScreenEnabled', String(splashScreenToggle.checked));
    });

    mapDisplayToggle.addEventListener('change', () => {
        localStorage.setItem('mapDisplayEnabled', String(mapDisplayToggle.checked));
    });

    defaultStartPageSelect.addEventListener('change', () => {
        localStorage.setItem('defaultStartPage', defaultStartPageSelect.value);
    });

    updateIntervalSelect.addEventListener('change', () => {
        localStorage.setItem('updateInterval', updateIntervalSelect.value);
    });

    languageSelect.addEventListener('change', () => {
        const lang = languageSelect.value;
        setCurrentLang(lang);
        applyTranslations(document, lang);
        window.dispatchEvent(new CustomEvent('app:language-changed', { detail: { lang } }));
    });
}

export function activateSettingsPage() {
    initSettingsPage();
    syncSettingsUI();
}

export function deactivateSettingsPage() {}
