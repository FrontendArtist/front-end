'use client';

function buildBatchError(payload, fallbackMessage, status) {
    const error = new Error(payload?.error || payload?.message || fallbackMessage);
    error.status = status;
    if (payload?.code) error.code = payload.code;
    if (payload?.reason) error.reason = payload.reason;
    if (payload?.lineError) error.lineError = payload.lineError;
    return error;
}

export async function previewCheckoutBatch({ items, couponCode = null }, signal) {
    const response = await fetch('/api/course-carts/batch-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, couponCode: couponCode || null }),
        signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw buildBatchError(payload, 'بررسی قیمت سبد ممکن نیست.', response.status);
    }
    return payload;
}

export async function createCheckoutBatch({ batchId = null, items, couponCode = null }) {
    const response = await fetch('/api/course-carts/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ...(batchId ? { batchId } : {}),
            items,
            couponCode: couponCode || null,
        }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw buildBatchError(payload, 'آماده‌سازی دسته سفارش ممکن نیست.', response.status);
    }
    return payload;
}

export async function getActiveCheckoutBatch(signal) {
    const response = await fetch('/api/course-carts/batch', {
        method: 'GET',
        cache: 'no-store',
        signal,
    });
    if (response.status === 204) return null;
    if (!response.ok) return null;
    return response.json().catch(() => null);
}

export async function getCheckoutBatch(id, { checkAvailability = false, signal } = {}) {
    const qs = checkAvailability ? '?checkAvailability=true' : '';
    const response = await fetch(`/api/course-carts/batch/${encodeURIComponent(id)}${qs}`, {
        method: 'GET',
        cache: 'no-store',
        signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw buildBatchError(payload, 'دریافت اطلاعات دسته سفارش ممکن نیست.', response.status);
    }
    return payload;
}

export async function patchCheckoutBatch(batchId, body) {
    const response = await fetch(`/api/course-carts/batch/${encodeURIComponent(batchId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw buildBatchError(payload, 'به‌روزرسانی دسته سفارش ممکن نیست.', response.status);
    }
    return payload;
}

export async function hydrateCartItemOrigins(items, signal) {
    const physicalItems = (Array.isArray(items) ? items : [])
        .filter((item) => !item?.type || item.type === 'product')
        .map((item) => ({
            externalId: item.variantId || item.externalId || item.documentId || item.externalCourseId || item.id,
            documentId: item.documentId || null,
            variantId: item.variantId || null,
        }))
        .filter((i) => i.externalId);

    if (physicalItems.length === 0) return {};

    const response = await fetch('/api/products/origins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: physicalItems }),
        signal,
    });
    if (!response.ok) return {};
    const data = await response.json().catch(() => ({}));
    return data?.origins || {};
}
