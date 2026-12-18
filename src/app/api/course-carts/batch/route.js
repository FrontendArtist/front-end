import { getServerSession } from 'next-auth';
import { paymentAuthOptions } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { STRAPI_API_URL } from '@/lib/api';
import { buyerFacingText } from '@/lib/buyerFacingText';

export async function GET(request) {
    const session = await getServerSession(paymentAuthOptions);
    if (!session?.user?.jwt) {
        return NextResponse.json({ error: 'نیاز به ورود به حساب کاربری است.' }, { status: 401 });
    }
    try {
        const response = await fetch(`${STRAPI_API_URL}/api/course-carts/batch-active`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${session.user.jwt}` },
            cache: 'no-store',
            signal: request.signal,
        });
        if (response.status === 204) {
            return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
        }
        const data = await response.json().catch(() => ({}));
        return NextResponse.json(data, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
        if (error?.name === 'AbortError') return new NextResponse(null, { status: 499 });
        return NextResponse.json({ error: 'خطا در بررسی سبد فعال' }, { status: 502 });
    }
}

export async function POST(request) {
    const session = await getServerSession(paymentAuthOptions);
    if (!session?.user?.jwt) {
        return NextResponse.json({ error: 'برای ثبت سفارش وارد حساب کاربری شوید.' }, { status: 401 });
    }
    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }

    if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 100) {
        return NextResponse.json({ error: 'اقلام سبد معتبر نیست.' }, { status: 400 });
    }

    const forwardedBody = {
        ...(body.batchId ? { batchId: String(body.batchId).trim() } : {}),
        couponCode: typeof body?.couponCode === 'string' && body.couponCode.trim() ? body.couponCode.trim() : null,
        items: body.items.map((item) => ({
            externalId: String(item?.externalId || item?.integrationId || item?.documentId || item?.id || '').trim(),
            type: item?.type === 'course_chapter' || item?.type === 'chapter' ? 'course_chapter'
                : item?.type === 'product' ? 'product' : 'course',
            quantity: Number.isSafeInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 1,
        })),
    };

    try {
        const response = await fetch(`${STRAPI_API_URL}/api/course-carts/batch`, {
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
            const rawMessage = rawPayload?.error?.message || rawPayload?.error || rawPayload?.message || 'آماده‌سازی دسته سفارش ممکن نیست.';
            const shown = buyerFacingText(typeof rawMessage === 'string' ? rawMessage : 'آماده‌سازی دسته سفارش ممکن نیست.', rawReason);
            return NextResponse.json(
                { error: shown, ...(rawReason ? { reason: rawReason } : {}), ...(rawPayload?.lineError ? { lineError: rawPayload.lineError } : {}) },
                { status: response.status },
            );
        }
        return NextResponse.json(rawPayload, { status: 200, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
        if (error?.name === 'AbortError') return new NextResponse(null, { status: 499 });
        return NextResponse.json({ error: 'آماده‌سازی سفارش با خطا مواجه شد.' }, { status: 502 });
    }
}
