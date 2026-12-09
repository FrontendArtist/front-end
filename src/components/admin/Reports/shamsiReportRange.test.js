import {
    gregorianToShamsi,
    isShamsiLeapYear,
    presetRange,
    shamsiMonthLength,
    shamsiToGregorian,
} from './shamsiReportRange';

describe('shamsiReportRange', () => {
    test('locks Nowruz and Esfand boundaries', () => {
        expect(shamsiToGregorian(1403, 1, 1)).toEqual({ gy: 2024, gm: 3, gd: 20 });
        expect(shamsiToGregorian(1404, 1, 1)).toEqual({ gy: 2025, gm: 3, gd: 21 });
        expect(shamsiToGregorian(1405, 1, 1)).toEqual({ gy: 2026, gm: 3, gd: 21 });
        expect(gregorianToShamsi(2025, 3, 20)).toEqual({ jy: 1403, jm: 12, jd: 30 });
        expect(gregorianToShamsi(2025, 3, 21)).toEqual({ jy: 1404, jm: 1, jd: 1 });
        expect(gregorianToShamsi(2026, 3, 20)).toEqual({ jy: 1404, jm: 12, jd: 29 });
        expect(isShamsiLeapYear(1403)).toBe(true);
        expect(isShamsiLeapYear(1404)).toBe(false);
        expect(isShamsiLeapYear(1405)).toBe(false);
        expect(shamsiMonthLength(1403, 12)).toBe(30);
        expect(shamsiMonthLength(1404, 12)).toBe(29);
        expect(shamsiMonthLength(1405, 12)).toBe(29);
    });

    test('uses the Tehran civil date, including after UTC midnight', () => {
        const justAfterTehranMidnight = new Date('2026-12-08T20:30:00.000Z');
        expect(presetRange('today', justAfterTehranMidnight)).toEqual({
            fromDate: '2026-12-09',
            toDate: '2026-12-09',
        });
        expect(presetRange('last7', justAfterTehranMidnight)).toEqual({
            fromDate: '2026-12-03',
            toDate: '2026-12-09',
        });
    });

    test('matches the runtime Persian calendar in Tehran', () => {
        const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', {
            timeZone: 'Asia/Tehran',
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            numberingSystem: 'latn',
        }).formatToParts(new Date('2026-12-09T08:30:00.000Z'));
        const pick = (type) => Number(parts.find((part) => part.type === type)?.value);
        expect(gregorianToShamsi(2026, 12, 9)).toEqual({
            jy: pick('year'),
            jm: pick('month'),
            jd: pick('day'),
        });
    });

    test('this month, last month, and this year follow the Shamsi calendar', () => {
        const azarNinth = new Date('2026-12-09T08:30:00.000Z');
        expect(gregorianToShamsi(2026, 12, 9)).toEqual({ jy: 1405, jm: 9, jd: 18 });
        expect(presetRange('thisMonth', azarNinth)).toEqual({
            fromDate: '2026-11-22',
            toDate: '2026-12-21',
        });
        expect(presetRange('lastMonth', azarNinth)).toEqual({
            fromDate: '2026-10-23',
            toDate: '2026-11-21',
        });
        expect(presetRange('thisYear', azarNinth)).toEqual({
            fromDate: '2026-03-21',
            toDate: '2027-03-20',
        });
    });
});
