import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import { authOptions } from '@/lib/auth';
import { getStrapiBaseUrl } from '@/lib/api';
import { invalidateProductsCache } from '@/lib/revalidateCache';

const STRAPI_URL = getStrapiBaseUrl();

export async function PUT(request) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.jwt || session.user.role?.type !== 'administrator') {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const items = body?.items;
    if (!Array.isArray(items) || items.length === 0) {
        return NextResponse.json({ error: 'لیست چیدمان محصولات نامعتبر است' }, { status: 400 });
    }

    try {
        const res = await fetch(`${STRAPI_URL}/api/products/reorder`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session.user.jwt}`,
            },
            cache: 'no-store',
            body: JSON.stringify({ items }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            return NextResponse.json(
                { error: data?.error?.message || 'خطا در ذخیره چیدمان محصولات' },
                { status: res.status }
            );
        }

        invalidateProductsCache();
        return NextResponse.json(data, { status: 200 });
    } catch {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
