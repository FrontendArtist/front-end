import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { paymentAuthOptions } from '@/lib/auth';
import { BYEMONEY_API_URL } from '@/lib/byeMoneySync';
import { buyerFacingText } from '@/lib/buyerFacingText';
import { isNonEmptyUuid, parseReplaceTarget } from '@/lib/checkoutReplaceTarget';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

const FORBIDDEN_SELECTION_KEYS = new Set([
    'buyerId',
    'buyerExternalUserId',
    'userId',
    'ownerId',
    'scopeId',
    'price',
    'priceInNoor',
    'amount',
    'amountRial',
    'total',
    'totals',
    'status',
    'paymentId',
    'topUpRequestId',
    'group',
    'groups',
    'discount',
    'discountAmount',
    'couponDiscountInNoor',
    'couponOverride',
    'shippingAmountInNoor',
    'quote',
    'quoteVersion',
    'orders',
]);

export function isBatchUuid(value) {
    return isNonEmptyUuid(value);
}

export { parseReplaceTarget };

export function batchErrorResponse(code, error, status, extra = {}) {
    return NextResponse.json(
        {
            code,
            error,
            batchId: extra.batchId ?? null,
            lines: Array.isArray(extra.lines) ? extra.lines : [],
        },
        { status, headers: NO_STORE_HEADERS },
    );
}

function hasForbiddenKeys(obj) {
    if (!obj || typeof obj !== 'object') return false;
    return Object.keys(obj).some((key) => FORBIDDEN_SELECTION_KEYS.has(key));
}

function normalizeBatchItemType(rawType) {
    if (rawType === 'course') return 'course';
    if (rawType === 'course_chapter' || rawType === 'chapter') return 'course_chapter';
    if (rawType === 'product') return 'product';
    return null;
}

export function parseBatchSelection(body, { requireBatchId = false, allowReplaceTarget = false } = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { error: 'درخواست نامعتبر است.' };
    }
    if (hasForbiddenKeys(body)) {
        return { error: 'فیلدهای غیرمجاز در درخواست سبد پذیرفته نمی‌شود.' };
    }

    let batchId = null;
    if (requireBatchId) {
        if (!isBatchUuid(body.batchId)) {
            return { error: 'شناسه دسته تسویه معتبر نیست.' };
        }
        batchId = body.batchId.trim();
    }

    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 100) {
        return { error: 'اقلام سبد معتبر نیست.' };
    }

    const seen = new Set();
    const items = [];
    for (const raw of body.items) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw) || hasForbiddenKeys(raw)) {
            return { error: 'مشخصات اقلام سبد معتبر نیست.' };
        }
        const type = normalizeBatchItemType(raw.type);
        if (!type) {
            return { error: 'نوع قلم سبد معتبر نیست.' };
        }
        const externalId = typeof raw.externalId === 'string' ? raw.externalId.trim() : '';
        if (!externalId || externalId.length > 100) {
            return { error: 'شناسه قلم سبد معتبر نیست.' };
        }
        const quantity = raw.quantity === undefined ? 1 : raw.quantity;
        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            return { error: 'تعداد قلم سبد معتبر نیست.' };
        }
        if ((type === 'course' || type === 'course_chapter') && quantity !== 1) {
            return { error: 'تعداد اقلام دیجیتال باید برابر ۱ باشد.' };
        }
        const pairKey = `${type}:${externalId}`;
        if (seen.has(pairKey)) {
            return { error: 'قلم تکراری در سبد مجاز نیست.' };
        }
        seen.add(pairKey);
        items.push({ type, externalId, quantity });
    }

    items.sort((a, b) => {
        if (a.type !== b.type) return a.type < b.type ? -1 : 1;
        if (a.externalId !== b.externalId) return a.externalId < b.externalId ? -1 : 1;
        return 0;
    });

    let couponCode = null;
    if (body.couponCode != null) {
        if (typeof body.couponCode !== 'string') {
            return { error: 'کد تخفیف معتبر نیست.' };
        }
        const trimmed = body.couponCode.trim().toUpperCase();
        if (trimmed.length > 100) {
            return { error: 'کد تخفیف معتبر نیست.' };
        }
        couponCode = trimmed || null;
    }

    let replaceTarget = null;
    if (body.replaceTarget !== undefined && body.replaceTarget !== null) {
        if (!allowReplaceTarget) {
            return { error: 'هدف جایگزینی در پیش‌نمایش مجاز نیست.' };
        }
        const parsedTarget = parseReplaceTarget(body.replaceTarget);
        if (parsedTarget.error) {
            return { error: parsedTarget.error };
        }
        replaceTarget = parsedTarget.value;
    }

    return {
        value: {
            ...(requireBatchId ? { batchId } : {}),
            items,
            couponCode,
            ...(replaceTarget ? { replaceTarget } : {}),
        },
    };
}

function sanitizeBatchPayload(payload) {
    if (!payload || typeof payload !== 'object') return payload;
    const sanitizeQuote = (quote) => {
        if (!quote || typeof quote !== 'object') return quote;
        return {
            ...quote,
            ...(Array.isArray(quote.groups)
                ? {
                    groups: quote.groups.map((g) => ({
                        ...g,
                        ...(typeof g?.shippingRuleLabel === 'string'
                            ? { shippingRuleLabel: buyerFacingText(g.shippingRuleLabel) }
                            : {}),
                    })),
                }
                : {}),
        };
    };

    const next = { ...payload };
    if (typeof next.error === 'string') {
        next.error = buyerFacingText(next.error, next.code);
    }
    if (next.quote) next.quote = sanitizeQuote(next.quote);
    if (next.batch?.quote) {
        next.batch = { ...next.batch, quote: sanitizeQuote(next.batch.quote) };
    }
    return next;
}

export async function getBatchSessionJwt() {
    const session = await getServerSession(paymentAuthOptions);
    if (!session?.user?.id || !session?.user?.jwt) return null;
    return session.user.jwt;
}

export async function callByeMoneyCheckoutBatch({ jwt, method = 'GET', path = '', body = undefined, signal = undefined }) {
    const response = await fetch(`${BYEMONEY_API_URL}/api/checkout-batches${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${jwt}`,
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        cache: 'no-store',
        signal,
    });

    if (response.status === 204) {
        return { ok: true, status: 204, data: null };
    }

    const raw = await response.json().catch(() => ({}));
    const data = sanitizeBatchPayload(raw);
    return { ok: response.ok, status: response.status, data };
}

export async function proxyCheckoutBatch({ method = 'GET', path = '', body = undefined, signal = undefined }) {
    const jwt = await getBatchSessionJwt();
    if (!jwt) {
        return batchErrorResponse('UNAUTHORIZED', 'برای ادامه باید وارد حساب کاربری خود شوید.', 401);
    }
    try {
        const result = await callByeMoneyCheckoutBatch({ jwt, method, path, body, signal });
        if (result.status === 204) {
            return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
        }
        return NextResponse.json(result.data, { status: result.status, headers: NO_STORE_HEADERS });
    } catch (error) {
        if (error?.name === 'AbortError') {
            return new NextResponse(null, { status: 499, headers: NO_STORE_HEADERS });
        }
        return batchErrorResponse(
            'BATCH_UNAVAILABLE',
            'ارتباط با سامانه مالی موقتاً برقرار نشد. لطفاً دوباره تلاش کنید.',
            503,
        );
    }
}
