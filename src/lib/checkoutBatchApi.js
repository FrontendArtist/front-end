'use client';

import {
    buildReplaceTarget,
    isTargetReplaceable,
    parseReplaceTarget,
} from '@/lib/checkoutReplaceTarget';

const volatileBatchStorage = new Map();

export const ACTIVE_BATCH_STATUSES = new Set(['Preparing', 'Ready', 'AwaitingTopUp', 'Finalizing']);
export const TERMINAL_BATCH_STATUSES = new Set(['Paid', 'Cancelled', 'Failed', 'Expired', 'Review']);

export const BATCH_REASON_MESSAGES = {
    RESERVATION_EXPIRED: 'مهلت رزرو اقلام به پایان رسید. لطفاً برای بررسی موجودی و قیمت تازه، خرید را دوباره از سبد شروع کنید.',
    STOCK_UNAVAILABLE: 'موجودی برخی اقلام تغییر کرده است. هیچ قلمی بدون تأیید شما حذف نشد؛ سبد را بررسی کنید.',
    ITEM_UNAVAILABLE: 'یکی از اقلام سبد در دسترس نیست یا پیش‌تر خریداری شده است. سبد را بررسی کنید.',
    ORIGIN_INVALID: 'مبدأ ارسال یکی از کالاها معتبر نیست. لطفاً کمی بعد دوباره تلاش کنید یا با پشتیبانی تماس بگیرید.',
    ADDRESS_CHANGED: 'آدرس تحویل تغییر کرده است. لطفاً قیمت و هزینه ارسال را دوباره بررسی کنید.',
    COUPON_INVALID: 'کد تخفیف برای این سبد معتبر نیست یا ظرفیت آن تکمیل شده است.',
    INSUFFICIENT_BALANCE: 'موجودی کیف نور برای تکمیل خرید کافی نیست.',
    QUOTE_CHANGED: 'قیمت، تخفیف یا هزینه ارسال تغییر کرده است. مبلغ جدید را بررسی و دوباره تأیید کنید.',
    ROUTE_CHANGED: 'ترکیب مبدأهای ارسال سبد تغییر کرده است. لطفاً سبد را دوباره بررسی کنید.',
    ACTIVE_CHECKOUT: 'یک درخواست خرید فعال دیگر برای شما ثبت است. می‌توانید وضعیت آن را بررسی کنید یا با «بررسی و ادامه پرداخت» خرید جدید را آغاز کنید.',
    BATCH_REPLACED: 'این درخواست خرید با درخواست جدیدتر جایگزین شده است.',
    BATCH_CONFLICT: 'تغییر وضعیت این خرید در حال حاضر ممکن نیست. لطفاً وضعیت فعلی را بررسی کنید.',
    BATCH_UNAVAILABLE: 'ارتباط با سامانه مالی موقتاً برقرار نشد. لطفاً لحظاتی بعد دوباره بررسی کنید.',
    CART_UNAVAILABLE: 'ارتباط با سامانه مالی موقتاً برقرار نشد. لطفاً لحظاتی بعد دوباره تلاش کنید.',
    TOPUP_REJECTED: 'پرداخت بانکی تأیید نشد؛ هیچ سفارشی ثبت نشده است.',
    TOPUP_REVIEW: 'پرداخت بانکی در صف بررسی مالی است. پس از بررسی، وضعیت در کیف نور مشخص می‌شود.',
    TOPUP_EXCEPTIONAL: 'تأیید پرداخت به‌صورت استثنایی ثبت شده و مبلغ در کیف نور قرار گرفته است. برای خرید، سفارش تازه ثبت کنید.',
    TOPUP_REFUNDED: 'مبلغ پرداختی به‌صورت دستی بازپرداخت شده و سفارشی ثبت نشده است.',
};

export function getBatchReasonMessage(reasonCode, fallback = null) {
    if (reasonCode && Object.prototype.hasOwnProperty.call(BATCH_REASON_MESSAGES, reasonCode)) {
        return BATCH_REASON_MESSAGES[reasonCode];
    }
    return fallback;
}

export function isBatchPollingNeeded(batch) {
    if (!batch || typeof batch !== 'object') return false;
    if (batch.status === 'Preparing' || batch.status === 'Finalizing') return true;
    if (batch.status === 'AwaitingTopUp' && ['Pending', 'Confirmed'].includes(batch.topUpStatus)) return true;
    if (batch.status === 'Paid' && batch.syncStatus === 'CommitPending') return true;
    return false;
}

export function extractPurchasedLines(batch) {
    if (batch?.status !== 'Paid' || !Array.isArray(batch.orders) || batch.orders.length === 0) {
        return [];
    }
    const paidGroupKeys = new Set(batch.orders.map((o) => o?.groupKey).filter(Boolean));
    const groups = Array.isArray(batch.quote?.groups) ? batch.quote.groups : [];
    const lines = [];
    for (const group of groups) {
        if (!paidGroupKeys.has(group?.groupKey)) continue;
        for (const item of group.items || []) {
            if (!item?.externalId) continue;
            lines.push({
                type: item.type,
                externalId: String(item.externalId),
                quantity: Number.isSafeInteger(item.quantity) && item.quantity > 0 ? item.quantity : 1,
            });
        }
    }
    return lines;
}

const failedStorageWrites = new Set();

function readStored(key) {
    if (failedStorageWrites.has(key)) return volatileBatchStorage.get(key) ?? null;
    try {
        return sessionStorage.getItem(key);
    } catch {
        return volatileBatchStorage.get(key) || null;
    }
}

function writeStored(key, value) {
    if (value === null || value === undefined) {
        volatileBatchStorage.delete(key);
    } else {
        volatileBatchStorage.set(key, String(value));
    }
    try {
        if (value === null || value === undefined) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, String(value));
        failedStorageWrites.delete(key);
    } catch {
        // حتی اگر خواندن مقدار قبلی ممکن باشد، آخرین تغییر همین صفحه معتبر است.
        failedStorageWrites.add(key);
    }
}

export function getPendingBatchPayment(userId) {
    return readStored('checkout-batch-payment:' + (userId ?? ''));
}

export function setPendingBatchPayment(userId, batchId) {
    writeStored('checkout-batch-payment:' + (userId ?? ''), batchId);
}

export function normalizeSelectionItems(items) {
    return (Array.isArray(items) ? items : [])
        .map((item) => ({
            type: item?.type === 'course_chapter' || item?.type === 'chapter'
                ? 'course_chapter'
                : item?.type === 'product'
                    ? 'product'
                    : 'course',
            externalId: String(item?.externalId || '').trim(),
            quantity: Number.isSafeInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 1,
        }))
        .sort((a, b) => {
            if (a.type !== b.type) return a.type < b.type ? -1 : 1;
            if (a.externalId !== b.externalId) return a.externalId < b.externalId ? -1 : 1;
            return 0;
        });
}

function normalizeCoupon(couponCode) {
    if (typeof couponCode !== 'string') return null;
    const trimmed = couponCode.trim().toUpperCase();
    return trimmed || null;
}

function batchStorageKey(userId, items, couponCode) {
    return `checkout-batch:${JSON.stringify([userId ?? null, normalizeSelectionItems(items), normalizeCoupon(couponCode)])}`;
}

export function generateBatchId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getStoredBatchId(userId, items, couponCode = null) {
    return readStored(batchStorageKey(userId, items, couponCode));
}

export function getOrCreateBatchId(userId, items, couponCode = null) {
    const key = batchStorageKey(userId, items, couponCode);
    const existing = readStored(key);
    if (existing) return existing;
    const id = generateBatchId();
    writeStored(key, id);
    return id;
}

export function clearStoredBatchId(userId, items, couponCode = null) {
    writeStored(batchStorageKey(userId, items, couponCode), null);
}

export function clearStoredBatchReferences(batchId) {
    if (!batchId) return;
    const target = String(batchId);
    const keys = new Set();
    const isBatchKey = (key) => key && (key.startsWith('checkout-batch:') || key.startsWith('checkout-batch-payment:'));
    for (const [key, value] of volatileBatchStorage.entries()) {
        if (isBatchKey(key) && value === target) {
            keys.add(key);
        }
    }
    try {
        for (let i = 0; i < sessionStorage.length; i += 1) {
            const key = sessionStorage.key(i);
            if (isBatchKey(key) && sessionStorage.getItem(key) === target) {
                keys.add(key);
            }
        }
    } catch {
        // اگر sessionStorage در دسترس نباشد، کلیدهای حافظهٔ موقت پاک می‌شوند.
    }
    for (const key of keys) {
        writeStored(key, null);
    }
}

export function replaceStoredBatchId(userId, items, couponCode = null) {
    const id = generateBatchId();
    writeStored(batchStorageKey(userId, items, couponCode), id);
    return id;
}

export { buildReplaceTarget, isTargetReplaceable };

export function matchesActiveBatchSelection(batch, items, couponCode = null, hasPhysicalProducts = false, userAddress = null) {
    if (!batch || typeof batch !== 'object' || !Array.isArray(batch.quote?.groups)) return false;
    const quoteItems = batch.quote.groups.flatMap((g) => (Array.isArray(g?.items) ? g.items : []));
    const batchNorm = normalizeSelectionItems(quoteItems);
    const localNorm = normalizeSelectionItems(items);
    if (batchNorm.length !== localNorm.length) return false;
    for (let i = 0; i < batchNorm.length; i += 1) {
        if (
            batchNorm[i].type !== localNorm[i].type ||
            batchNorm[i].externalId !== localNorm[i].externalId ||
            batchNorm[i].quantity !== localNorm[i].quantity
        ) {
            return false;
        }
    }
    if (normalizeCoupon(batch.quote?.couponCode) !== normalizeCoupon(couponCode)) return false;
    if (!hasPhysicalProducts) return true;
    const batchAddrVersion = typeof batch.quote?.addressVersion === 'string' && batch.quote.addressVersion.trim()
        ? batch.quote.addressVersion.trim()
        : null;
    const userAddrVersion = typeof userAddress?.addressVersion === 'string' && userAddress.addressVersion.trim()
        ? userAddress.addressVersion.trim()
        : null;
    if (!batchAddrVersion || !userAddrVersion) return false;
    return batchAddrVersion === userAddrVersion;
}

export function sameBatchQuote(left, right) {
    if (!left || !right) return false;
    const normTotals = (t) => [
        Number(t?.originalTotalInNoor ?? 0),
        Number(t?.itemDiscountInNoor ?? 0),
        Number(t?.couponDiscountInNoor ?? 0),
        Number(t?.shippingAmountInNoor ?? 0),
        Number(t?.priceInNoor ?? 0),
    ];
    const sig = (q) => JSON.stringify([
        normalizeCoupon(q.couponCode),
        q.addressVersion || null,
        normTotals(q.totals),
        [...(Array.isArray(q.groups) ? q.groups : [])]
            .sort((a, b) => String(a.groupKey).localeCompare(String(b.groupKey), 'en'))
            .map((g) => [
                g.groupKey,
                g.shippingOriginId || null,
                normTotals(g.totals),
                [...(Array.isArray(g.items) ? g.items : [])]
                    .sort((a, b) => {
                        const ka = `${a.type}:${a.externalId}`;
                        const kb = `${b.type}:${b.externalId}`;
                        return ka < kb ? -1 : ka > kb ? 1 : 0;
                    })
                    .map((i) => [
                        i.type,
                        i.externalId,
                        Number(i.quantity ?? 1),
                        Number(i.basePriceInNoor ?? 0),
                        Number(i.itemDiscountInNoor ?? 0),
                        Number(i.couponDiscountInNoor ?? 0),
                        Number(i.priceInNoor ?? 0),
                    ]),
            ]),
    ]);
    return sig(left) === sig(right);
}

function buildBatchError(payload, fallbackMessage, status) {
    const code = payload?.code || (status === 503 ? 'BATCH_UNAVAILABLE' : null);
    const rawError = status === 503
        ? (getBatchReasonMessage(code) || 'ارتباط با سامانه مالی موقتاً برقرار نشد. لطفاً لحظاتی بعد دوباره تلاش کنید.')
        : (payload?.error || payload?.message || getBatchReasonMessage(code) || fallbackMessage);
    const error = new Error(rawError);
    error.status = status;
    if (code) error.code = code;
    if (payload?.batchId) error.batchId = payload.batchId;
    if (Array.isArray(payload?.lines)) error.lines = payload.lines;
    if (payload?.reason) error.reason = payload.reason;
    return error;
}

export async function previewCheckoutBatch({ items, couponCode = null }, signal) {
    const response = await fetch('/api/checkout-batches/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            items: normalizeSelectionItems(items),
            couponCode: normalizeCoupon(couponCode),
        }),
        cache: 'no-store',
        signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw buildBatchError(payload, 'بررسی قیمت سبد ممکن نیست.', response.status);
    }
    return payload;
}

export async function createCheckoutBatch({ batchId, items, couponCode = null, replaceTarget = null }, signal) {
    let normalizedReplaceTarget = null;
    if (replaceTarget != null) {
        const parsed = parseReplaceTarget(replaceTarget);
        if (parsed.error) {
            throw buildBatchError({ code: 'BATCH_INVALID', error: parsed.error }, parsed.error, 400);
        }
        normalizedReplaceTarget = parsed.value;
    }
    const response = await fetch('/api/checkout-batches/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            batchId,
            items: normalizeSelectionItems(items),
            couponCode: normalizeCoupon(couponCode),
            ...(normalizedReplaceTarget ? { replaceTarget: normalizedReplaceTarget } : {}),
        }),
        cache: 'no-store',
        signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw buildBatchError(payload, 'آماده‌سازی دسته سفارش ممکن نیست.', response.status);
    }
    return { status: response.status, batch: payload };
}

export async function getActiveCheckoutBatch(signal) {
    const response = await fetch('/api/checkout-batches/active', {
        method: 'GET',
        cache: 'no-store',
        signal,
    });
    if (response.status === 204) return null;
    if (!response.ok) return null;
    return response.json().catch(() => null);
}

export async function getCheckoutBatch(batchId, signal) {
    const response = await fetch(`/api/checkout-batches/${encodeURIComponent(batchId)}`, {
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

export async function getCheckoutBatchByTopUp(topUpRequestId, signal) {
    const response = await fetch(`/api/checkout-batches/by-topup/${encodeURIComponent(topUpRequestId)}`, {
        method: 'GET',
        cache: 'no-store',
        signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw buildBatchError(payload, 'دریافت وضعیت خرید ممکن نیست.', response.status);
    }
    return payload;
}

export async function cancelCheckoutBatch(batchId, signal) {
    const response = await fetch(`/api/checkout-batches/${encodeURIComponent(batchId)}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
        cache: 'no-store',
        signal,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw buildBatchError(payload, 'انصراف از این خرید ممکن نیست.', response.status);
    }
    return { status: response.status, batch: payload };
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
