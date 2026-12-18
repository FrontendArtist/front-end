import { getServerSession } from 'next-auth';
import { paymentAuthOptions } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { STRAPI_API_URL } from '@/lib/api';
import { buyerFacingText } from '@/lib/buyerFacingText';

function sanitizeBatchPreview(data) {
    if (!data || typeof data !== 'object') return data;
    const next = { ...data };
    if (Array.isArray(next.groups)) {
        next.groups = next.groups.map((g) => ({
            ...g,
            ...(typeof g.shippingRuleLabel === 'string'
                ? { shippingRuleLabel: buyerFacingText(g.shippingRuleLabel) }
                : {}),
        }));
    }
    return next;
}

export async function POST(request) {
    const session = await getServerSession(paymentAuthOptions);
    if (!session?.user?.jwt) {
        return NextResponse.json({ error: 'برای بررسی سبد وارد حساب کاربری شوید.' }, { status: 401 });
    }
    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'درخواست سبد معتبر نیست.' }, { status: 400 });
    }

    if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 100) {
        return NextResponse.json({ error: 'اقلام سبد معتبر نیست.' }, { status: 400 });
    }

    const forwardedBody = {
        couponCode: typeof body?.couponCode === 'string' && body.couponCode.trim() ? body.couponCode.trim() : null,
        items: body.items.map((item) => ({
            externalId: String(item?.externalId || item?.integrationId || item?.documentId || item?.id || '').trim(),
            type: item?.type === 'course_chapter' || item?.type === 'chapter' ? 'course_chapter'
                : item?.type === 'product' ? 'product' : 'course',
            quantity: Number.isSafeInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 1,
        })),
    };
    if (forwardedBody.items.some((i) => !i.externalId)) {
        return NextResponse.json({ error: 'شناسه اقلام سبد معتبر نیست.' }, { status: 400 });
    }

    try {
        const response = await fetch(`${STRAPI_API_URL}/api/course-carts/batch-preview`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${session.user.jwt}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(forwardedBody),
            cache: 'no-store',
            signal: request.signal,
        });
        const rawPayload = await response.json().catch(() => ({}));
        if (!response.ok) {
            const rawReason = rawPayload?.reason || rawPayload?.error?.reason || null;
            const rawMessage = rawPayload?.error?.message || rawPayload?.error || rawPayload?.message || 'بررسی قیمت سبد ممکن نیست.';
            const shown = buyerFacingText(typeof rawMessage === 'string' ? rawMessage : 'بررسی قیمت سبد ممکن نیست.', rawReason);
            return NextResponse.json(
                { error: shown, ...(rawReason ? { reason: rawReason } : {}), ...(rawPayload?.lineError ? { lineError: rawPayload.lineError } : {}) },
                { status: response.status },
            );
        }
        return NextResponse.json(sanitizeBatchPreview(rawPayload), { status: 200, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
        if (error?.name === 'AbortError') return new NextResponse(null, { status: 499 });
        return NextResponse.json({ error: 'بررسی قیمت سبد با خطا مواجه شد.' }, { status: 502 });
    }
}
