import { STRAPI_API_URL } from '@/lib/api';
import { isOrderPaid } from '@/lib/constants/orderConstants';

/**
 * فراخوانی صرفاً سمت سرور برای بازیابی تحویل دوره روی سفارش پرداخت‌شده/تأییدشده.
 * POST /api/orders/:id/recover-delivery
 *
 * قواعد:
 * - این تابع فقط سمت سرور و با توکن معتبر (JWT ادمین یا API token سیستمی) اجرا می‌شود.
 * - برای سفارش‌های غیرپرداخت‌شده (unpaid/pending/canceled) فراخوانی انجام نمی‌شود (409 ORDER_NOT_PAID).
 * - هرگز نباید در مسیر callback تکراری یا صرفاً با دریافت شناسه سفارش از کاربر عادی صدا زده شود.
 *
 * @param {string|number} orderId
 * @param {{ authToken?: string, order?: object|null, baseUrl?: string }} options
 * @returns {Promise<{ ok: true, status: number, data: object } | { ok: false, status: number, code: string, error: string }>}
 */
export async function recoverPaidOrderDelivery(orderId, { authToken, order = null, baseUrl = STRAPI_API_URL } = {}) {
    const normalizedId = orderId !== null && orderId !== undefined ? String(orderId).trim() : '';
    if (!normalizedId) {
        return {
            ok: false,
            status: 400,
            code: 'INVALID_ORDER_ID',
            error: 'شناسهٔ سفارش الزامی است.',
        };
    }

    if (!authToken) {
        return {
            ok: false,
            status: 401,
            code: 'UNAUTHORIZED',
            error: 'مجوز معتبر برای بازیابی تحویل سفارش وجود ندارد.',
        };
    }

    if (order && !isOrderPaid(order)) {
        return {
            ok: false,
            status: 409,
            code: 'ORDER_NOT_PAID',
            error: 'بازیابی تحویل فقط برای سفارش‌های پرداخت‌شده مجاز است.',
        };
    }

    try {
        const res = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(normalizedId)}/recover-delivery`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${authToken}`,
            },
            cache: 'no-store',
        });

        const payload = await res.json().catch(() => ({}));

        if (res.ok && payload?.success !== false) {
            return {
                ok: true,
                status: res.status,
                data: payload,
            };
        }

        const code =
            payload?.code ||
            (res.status === 409
                ? 'ORDER_NOT_PAID'
                : res.status === 404
                    ? 'ORDER_NOT_FOUND'
                    : res.status === 403
                        ? 'FORBIDDEN'
                        : 'COURSE_ACCESS_DELIVERY_FAILED');

        const error =
            payload?.error?.message ||
            (typeof payload?.error === 'string' ? payload.error : '') ||
            'بازیابی دسترسی دوره با خطا مواجه شد.';

        return {
            ok: false,
            status: res.status || 500,
            code,
            error,
        };
    } catch (err) {
        return {
            ok: false,
            status: 502,
            code: 'DELIVERY_RECOVERY_NETWORK_ERROR',
            error: err?.message || 'خطا در ارتباط با سرور هنگام بازیابی تحویل سفارش.',
        };
    }
}
