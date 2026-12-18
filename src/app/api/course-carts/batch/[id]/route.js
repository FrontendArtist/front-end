import { getServerSession } from 'next-auth';
import { paymentAuthOptions } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { STRAPI_API_URL } from '@/lib/api';

export async function GET(request, { params }) {
    const session = await getServerSession(paymentAuthOptions);
    if (!session?.user?.jwt) {
        return NextResponse.json({ error: 'نیاز به ورود به حساب کاربری است.' }, { status: 401 });
    }
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const checkAvailability = searchParams.get('checkAvailability') === 'true' ? '?checkAvailability=true' : '';
    try {
        const response = await fetch(`${STRAPI_API_URL}/api/course-carts/batch/${encodeURIComponent(id)}${checkAvailability}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${session.user.jwt}` },
            cache: 'no-store',
            signal: request.signal,
        });
        const data = await response.json().catch(() => ({}));
        return NextResponse.json(data, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
        if (error?.name === 'AbortError') return new NextResponse(null, { status: 499 });
        return NextResponse.json({ error: 'خطا در دریافت اطلاعات دسته سفارش' }, { status: 502 });
    }
}

export async function PATCH(request, { params }) {
    const session = await getServerSession(paymentAuthOptions);
    if (!session?.user?.jwt) {
        return NextResponse.json({ error: 'نیاز به ورود به حساب کاربری است.' }, { status: 401 });
    }
    const { id } = await params;
    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400 });
    }
    try {
        const response = await fetch(`${STRAPI_API_URL}/api/course-carts/batch/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${session.user.jwt}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
            cache: 'no-store',
            signal: request.signal,
        });
        const data = await response.json().catch(() => ({}));
        return NextResponse.json(data, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
        if (error?.name === 'AbortError') return new NextResponse(null, { status: 499 });
        return NextResponse.json({ error: 'خطا در به‌روزرسانی دسته سفارش' }, { status: 502 });
    }
}
