/**
 * بازه‌های آمادهٔ گزارش سود بر اساس تقویم شمسی و روز مدنی تهران.
 * خروجی تاریخ میلادی YYYY-MM-DD است؛ تبدیل به UTC با افست ثابت +03:30 در صفحه انجام می‌شود.
 * بای‌مانی فقط همان UTC را می‌گیرد.
 */

import {
    gregorianToShamsi,
    isShamsiLeapYear,
    shamsiMonthLength,
    shamsiPartsToGregorianYmd,
    shamsiToGregorian,
    tehranGregorianParts,
    toGregorianYmd,
} from '@/lib/shamsiCalendar';

export {
    gregorianToShamsi,
    isShamsiLeapYear,
    shamsiMonthLength,
    shamsiToGregorian,
    tehranGregorianParts,
    toGregorianYmd,
};

export const REPORT_PRESETS = [
    { id: 'today', label: 'امروز' },
    { id: 'last7', label: '۷ روز' },
    { id: 'thisMonth', label: 'این ماه' },
    { id: 'lastMonth', label: 'ماه قبل' },
    { id: 'thisYear', label: 'امسال' },
];

export const DEFAULT_REPORT_PRESET = 'thisMonth';

function addGregorianDays(ymd, days) {
    const [gy, gm, gd] = ymd.split('-').map(Number);
    const shifted = new Date(Date.UTC(gy, gm - 1, gd + days));
    return toGregorianYmd({
        gy: shifted.getUTCFullYear(),
        gm: shifted.getUTCMonth() + 1,
        gd: shifted.getUTCDate(),
    });
}

/**
 * @returns {{ fromDate: string, toDate: string }} تاریخ‌های میلادیِ شامل، به وقت تهران
 */
export function presetRange(preset, now = new Date()) {
    const tehran = tehranGregorianParts(now);
    const todayYmd = toGregorianYmd(tehran);
    const today = gregorianToShamsi(tehran.gy, tehran.gm, tehran.gd);

    if (preset === 'today') {
        return { fromDate: todayYmd, toDate: todayYmd };
    }

    if (preset === 'last7') {
        return { fromDate: addGregorianDays(todayYmd, -6), toDate: todayYmd };
    }

    if (preset === 'lastMonth') {
        const year = today.jm === 1 ? today.jy - 1 : today.jy;
        const month = today.jm === 1 ? 12 : today.jm - 1;
        return {
            fromDate: shamsiPartsToGregorianYmd(year, month, 1),
            toDate: shamsiPartsToGregorianYmd(year, month, shamsiMonthLength(year, month)),
        };
    }

    if (preset === 'thisYear') {
        return {
            fromDate: shamsiPartsToGregorianYmd(today.jy, 1, 1),
            toDate: shamsiPartsToGregorianYmd(today.jy, 12, shamsiMonthLength(today.jy, 12)),
        };
    }

    return {
        fromDate: shamsiPartsToGregorianYmd(today.jy, today.jm, 1),
        toDate: shamsiPartsToGregorianYmd(today.jy, today.jm, shamsiMonthLength(today.jy, today.jm)),
    };
}
