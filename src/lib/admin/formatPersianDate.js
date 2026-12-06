/**
 * قالب‌بندی امن تاریخ به فارسی؛ در صورت نبودن یا نامعتبر بودن تاریخ، '—' برمی‌گرداند.
 *
 * @param {string|number|Date|null|undefined} value
 * @param {Intl.DateTimeFormatOptions} [options]
 * @returns {string}
 */
export function formatPersianDateSafe(value, options = { dateStyle: 'long' }) {
    if (value === null || value === undefined || value === '') return '—';
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('fa-IR', options).format(date);
}
