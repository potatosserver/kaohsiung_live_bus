import { applyTranslations, getCurrentLang, setCurrentLang } from '../i18n.js';
import { initCommonPage } from '../ui-common.js';

document.addEventListener('DOMContentLoaded', () => {
    initCommonPage('settings');

    const darkModeToggle = document.getElementById('darkModeToggle');
    const splashScreenToggle = document.getElementById('splashScreenToggle');
    const mapDisplayToggle = document.getElementById('mapDisplayToggle');
    const defaultStartPageSelect = document.getElementById('defaultStartPageSelect');
    const updateIntervalSelect = document.getElementById('updateIntervalSelect');
    const languageSelect = document.getElementById('languageSelect');

    // 初始化表單狀態
    darkModeToggle.checked = localStorage.getItem('darkMode') === 'true';
    splashScreenToggle.checked = localStorage.getItem('splashScreenEnabled') !== 'false';
    mapDisplayToggle.checked = localStorage.getItem('mapDisplayEnabled') !== 'false';
    defaultStartPageSelect.value = localStorage.getItem('defaultStartPage') || 'home';
    updateIntervalSelect.value = String(parseInt(localStorage.getItem('updateInterval'), 10) || 20);
    languageSelect.value = getCurrentLang();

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
    });
});
