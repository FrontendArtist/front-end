/**
 * رویداد سراسری سبک برای تازه‌سازی فوری شمارنده‌های سایدبار ادمین
 * پس از هر اقدام ادمین (تأیید/حذف نظر، خواندن/حذف پیام، ارسال سفارش، رسیدگی پرداخت، خروج نور و...).
 */
export const ADMIN_BADGES_REFRESH_EVENT = 'admin-sidebar-badges:refresh';

export function triggerAdminBadgesRefresh() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event(ADMIN_BADGES_REFRESH_EVENT));
}
