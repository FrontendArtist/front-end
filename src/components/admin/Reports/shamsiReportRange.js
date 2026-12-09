/**
 * بازه‌های آمادهٔ گزارش سود بر اساس تقویم شمسی و روز مدنی تهران.
 * خروجی تاریخ میلادی YYYY-MM-DD است؛ تبدیل به UTC با افست ثابت +03:30 در صفحه انجام می‌شود.
 * بای‌مانی فقط همان UTC را می‌گیرد.
 */

const TEHRAN_TZ = 'Asia/Tehran';
const BREAKS = [-61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178];

export const REPORT_PRESETS = [
    { id: 'today', label: 'امروز' },
    { id: 'last7', label: '۷ روز' },
    { id: 'thisMonth', label: 'این ماه' },
    { id: 'lastMonth', label: 'ماه قبل' },
    { id: 'thisYear', label: 'امسال' },
];

export const DEFAULT_REPORT_PRESET = 'thisMonth';

function div(a, b) {
    return Math.trunc(a / b);
}

function mod(a, b) {
    return a - Math.trunc(a / b) * b;
}

function pad(value) {
    return String(value).padStart(2, '0');
}

function jalCal(jy) {
    const bl = BREAKS.length;
    const gy = jy + 621;
    let leapJ = -14;
    let jp = BREAKS[0];
    if (jy < jp || jy >= BREAKS[bl - 1]) {
        throw new Error(`Invalid Shamsi year ${jy}`);
    }

    let jump = 0;
    for (let i = 1; i < bl; i += 1) {
        const jm = BREAKS[i];
        jump = jm - jp;
        if (jy < jm) break;
        leapJ += div(jump, 33) * 8 + div(mod(jump, 33), 4);
        jp = jm;
    }

    let n = jy - jp;
    leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
    if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;

    const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
    const march = 20 + leapJ - leapG;
    if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;

    let leap = mod(mod(n + 1, 33) - 1, 4);
    if (leap === -1) leap = 4;
    return { leap, gy, march };
}

function g2d(gy, gm, gd) {
    let day = div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
        + div(153 * mod(gm + 9, 12) + 2, 5)
        + gd - 34840408;
    day = day - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
    return day;
}

function d2g(jdn) {
    let j = 4 * jdn + 139361631;
    j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
    const i = div(mod(j, 1461), 4) * 5 + 308;
    const gd = div(mod(i, 153), 5) + 1;
    const gm = mod(div(i, 153), 12) + 1;
    const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
    return { gy, gm, gd };
}

function j2d(jy, jm, jd) {
    const cal = jalCal(jy);
    return g2d(cal.gy, 3, cal.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function d2j(jdn) {
    const gregorian = d2g(jdn);
    let jy = gregorian.gy - 621;
    const cal = jalCal(jy);
    const jdn1f = g2d(gregorian.gy, 3, cal.march);
    let k = jdn - jdn1f;
    if (k >= 0) {
        if (k <= 185) {
            return { jy, jm: 1 + div(k, 31), jd: mod(k, 31) + 1 };
        }
        k -= 186;
    } else {
        jy -= 1;
        k += 179;
        if (cal.leap === 1) k += 1;
    }
    return { jy, jm: 7 + div(k, 30), jd: mod(k, 30) + 1 };
}

export function isShamsiLeapYear(jy) {
    return jalCal(jy).leap === 0;
}

export function shamsiMonthLength(jy, jm) {
    if (jm <= 6) return 31;
    if (jm <= 11) return 30;
    return isShamsiLeapYear(jy) ? 30 : 29;
}

export function shamsiToGregorian(jy, jm, jd) {
    return d2g(j2d(jy, jm, jd));
}

export function gregorianToShamsi(gy, gm, gd) {
    return d2j(g2d(gy, gm, gd));
}

export function toGregorianYmd(parts) {
    return `${parts.gy}-${pad(parts.gm)}-${pad(parts.gd)}`;
}

export function tehranGregorianParts(date = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: TEHRAN_TZ,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        numberingSystem: 'latn',
    }).formatToParts(date);
    const pick = (type) => Number(parts.find((part) => part.type === type)?.value);
    return { gy: pick('year'), gm: pick('month'), gd: pick('day') };
}

function addGregorianDays(ymd, days) {
    const [gy, gm, gd] = ymd.split('-').map(Number);
    const shifted = new Date(Date.UTC(gy, gm - 1, gd + days));
    return toGregorianYmd({
        gy: shifted.getUTCFullYear(),
        gm: shifted.getUTCMonth() + 1,
        gd: shifted.getUTCDate(),
    });
}

function shamsiYmd(jy, jm, jd) {
    const gregorian = shamsiToGregorian(jy, jm, jd);
    return toGregorianYmd(gregorian);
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
            fromDate: shamsiYmd(year, month, 1),
            toDate: shamsiYmd(year, month, shamsiMonthLength(year, month)),
        };
    }

    if (preset === 'thisYear') {
        return {
            fromDate: shamsiYmd(today.jy, 1, 1),
            toDate: shamsiYmd(today.jy, 12, shamsiMonthLength(today.jy, 12)),
        };
    }

    return {
        fromDate: shamsiYmd(today.jy, today.jm, 1),
        toDate: shamsiYmd(today.jy, today.jm, shamsiMonthLength(today.jy, today.jm)),
    };
}
