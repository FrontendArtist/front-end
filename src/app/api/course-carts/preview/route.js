import { getServerSession } from 'next-auth';
import { paymentAuthOptions } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { STRAPI_API_URL } from '@/lib/api';
import { buyerFacingText } from '@/lib/buyerFacingText';
import { callByeMoneyCheckoutBatch } from '@/lib/checkoutBatchRoute';

function forBuyer(data) {
    if (!data || typeof data !== 'object') return data;
    const next = { ...data };
    if (typeof next.error === 'string') next.error = buyerFacingText(next.error, next.reason);
    else if (next.error && typeof next.error.message === 'string') {
        next.error = { ...next.error, message: buyerFacingText(next.error.message, next.error.reason || next.reason) };
    }
    if (typeof next.message === 'string') next.message = buyerFacingText(next.message, next.reason);
    if (typeof next.shippingRuleLabel === 'string') next.shippingRuleLabel = buyerFacingText(next.shippingRuleLabel);
    return next;
}

export async function POST(request) {
    const session = await getServerSession(paymentAuthOptions);
    if (!session?.user?.jwt) {
        return NextResponse.json({ error: 'برای بررسی سبد وارد حساب کاربری شوید.' }, { status: 401 });
    }
    let body;
    try { body = await request.json(); } catch {
        return NextResponse.json({ error: 'درخواست سبد معتبر نیست.' }, { status: 400 });
    }
    const forwardedBody = {
        couponCode: typeof body?.couponCode === 'string' && body.couponCode.trim() ? body.couponCode.trim() : null,
    };
    if (Array.isArray(body?.items) && body.items.length > 0) {
        if (body.items.length > 100) {
            return NextResponse.json({ error: 'تعداد اقلام سبد معتبر نیست.' }, { status: 400 });
        }
        forwardedBody.items = body.items.map(item => ({
            externalId: String(item?.externalId || item?.integrationId || item?.documentId || item?.id || '').trim(),
            type: item?.type === 'course_chapter' || item?.type === 'chapter' ? 'course_chapter'
                : item?.type === 'product' ? 'product' : 'course',
            quantity: Number.isSafeInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 1,
        }));
        if (forwardedBody.items.some(i => !i.externalId)) {
            return NextResponse.json({ error: 'شناسه اقلام سبد معتبر نیست.' }, { status: 400 });
        }
    } else if (Array.isArray(body?.externalCourseIds) && body.externalCourseIds.length > 0) {
        if (body.externalCourseIds.length > 100 || body.externalCourseIds.some(id => typeof id !== 'string' || !id.trim())) {
            return NextResponse.json({ error: 'شناسه دوره‌های سبد معتبر نیست.' }, { status: 400 });
        }
        forwardedBody.externalCourseIds = body.externalCourseIds;
    } else {
        return NextResponse.json({ error: 'سبد خرید خالی است.' }, { status: 400 });
    }

    try {
        if (forwardedBody.items?.some(item => item.type === 'product')) {
            const result = await callByeMoneyCheckoutBatch({
                jwt: session.user.jwt, method: 'POST', path: '/preview',
                body: forwardedBody, signal: request.signal,
            });
            const headers = { 'Cache-Control': 'no-store' };
            if (!result.ok) return NextResponse.json(result.data, { status: result.status, headers });
            const { route, quote } = result.data || {};
            if (route === 'Batch') {
                return NextResponse.json({ reason: 'MULTIPLE_ORIGINS', error: 'سبد شامل چند مبدأ ارسال است.' }, { status: 409, headers });
            }
            const totals = quote?.totals;
            const groups = quote?.groups;
            const physical = Array.isArray(groups) ? groups.filter(group => group.shippingOriginId) : [];
            if (route !== 'Cart' || physical.length !== 1 ||
                !groups.every(group => Array.isArray(group.items)) ||
                !['originalTotalInNoor', 'itemDiscountInNoor', 'couponDiscountInNoor', 'shippingAmountInNoor', 'priceInNoor']
                    .every(key => Number.isSafeInteger(totals?.[key]) && totals[key] >= 0)) {
                return NextResponse.json({ code: 'CART_UNAVAILABLE', error: 'پاسخ سامانه مالی معتبر نیست.' }, { status: 503, headers });
            }
            const origin = physical[0];
            return NextResponse.json({
                ...totals,
                couponCode: quote.couponCode,
                addressVersion: quote.addressVersion,
                shippingOriginId: origin.shippingOriginId,
                shippingOriginLabel: origin.shippingOriginLabel,
                shippingRuleLabel: origin.shippingRuleLabel,
                items: groups.flatMap(group => group.items),
            }, { headers });
        }
        // هویت فقط از توکن نشست است؛ قیمت و شناسهٔ خریدار مرورگر ارسال نمی‌شوند.
        const response = await fetch(`${STRAPI_API_URL}/api/course-carts/preview`, {
            method: 'POST', headers: { Authorization: `Bearer ${session.user.jwt}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(forwardedBody),
            cache: 'no-store', signal: request.signal,
        });
        const rawPayload = await response.json();
        if (!response.ok) {
            const rawCode = typeof rawPayload?.code === 'string' && rawPayload.code.trim()
                ? rawPayload.code.trim()
                : ((typeof rawPayload?.error?.code === 'string' && rawPayload.error.code.trim()) ? rawPayload.error.code.trim() : null);
            const rawLineError = rawPayload?.lineError && typeof rawPayload.lineError === 'object'
                ? rawPayload.lineError
                : null;
            const rawReason = (typeof rawPayload?.reason === 'string' && rawPayload.reason.trim())
                ? rawPayload.reason.trim()
                : ((typeof rawPayload?.error?.reason === 'string' && rawPayload.error.reason.trim())
                    ? rawPayload.error.reason.trim()
                    : ((typeof rawLineError?.reason === 'string' && rawLineError.reason.trim()) ? rawLineError.reason.trim() : null));
            const rawMessage = rawPayload?.error?.message || rawPayload?.error || rawPayload?.message || 'بررسی قیمت سبد ممکن نیست.';
            const rawText = typeof rawMessage === 'string' ? rawMessage : 'بررسی قیمت سبد ممکن نیست.';
            const shown = buyerFacingText(rawText, rawReason);
            if (
                (typeof rawMessage === 'string' && shown !== rawText)
                || rawReason === 'SHIPPING_CONFIG_ERROR'
                || rawReason === 'CARRIER_UNAVAILABLE'
            ) {
                console.error('[PREVIEW_SHIPPING_CONFLICT]', response.status, { reason: rawReason, message: rawText });
            }
            const errorBody = { error: shown };
            if (rawCode) errorBody.code = rawCode;
            if (rawReason) errorBody.reason = rawReason;
            if (rawLineError) errorBody.lineError = rawLineError;
            return NextResponse.json(errorBody, { status: response.status });
        }
        const data = forBuyer(rawPayload);
        return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
        return NextResponse.json({ error: 'ارتباط با سرویس قیمت‌گذاری برقرار نشد.' }, { status: 503 });
    }
}
