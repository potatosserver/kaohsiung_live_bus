import { getRouteUrl } from '../config.js';
import { t } from '../i18n.js';
import { initCommonPage } from '../ui-common.js';

document.addEventListener('DOMContentLoaded', () => {
    initCommonPage('lrt');

    const lrtClockwiseBtn = document.getElementById('lrtClockwiseBtn');
    const lrtCounterClockwiseBtn = document.getElementById('lrtCounterClockwiseBtn');

    lrtClockwiseBtn?.addEventListener('click', () => {
        window.location.href = getRouteUrl('3000', {
            name: t('lrtClockwise'),
            desc: '籬仔內 → 凱旋公園',
        });
    });

    lrtCounterClockwiseBtn?.addEventListener('click', () => {
        window.location.href = getRouteUrl('3001', {
            name: t('lrtCounterClockwise'),
            desc: '籬仔內 → 凱旋公園',
        });
    });
});
