/**
 * @file src/app/api/admin/products/route.js
 * @description API Route for creating a new product (POST)
 *
 * 🔐 Security: JWT is read server-side from session, never exposed to browser.
 * 📌 Strapi v5: images/categories/tags are sent as arrays of documentIds / ids.
 */

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getStrapiBaseUrl } from '@/lib/api';
import { NextResponse } from 'next/server';
import { invalidateProductsCache } from '@/lib/revalidateCache';

const STRAPI_URL = getStrapiBaseUrl();

export async function POST(request) {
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

    const {
        title, slug, price, purchasePrice, discountPercent, discountUntil,
        weight, boxTypeId, isFragile, shippingOrigin, stock, isAvailable,
        hasVariants, variantOptionLabel, variants, displayOrder,
        description, shortDescription, specifications,
        images, coverCrop, categories, tags, publishedAt,
    } = body;

    const strapiPayload = {
        data: {
            title,
            slug,
            price: price != null ? Number(price) : null,
            ...(purchasePrice != null && purchasePrice !== '' ? { purchasePrice: Number(purchasePrice), purchasePriceCurrency: 'IRR' } : {}),
            ...(discountPercent != null ? { discountPercent: Number(discountPercent) } : {}),
            discountUntil: discountUntil || null,
            ...(weight != null && weight !== '' ? { weight: Number(weight) } : {}),
            ...(boxTypeId ? { boxTypeId } : {}),
            ...(isFragile !== undefined ? { isFragile: Boolean(isFragile) } : {}),
            ...(shippingOrigin ? { shippingOrigin } : {}),
            stock: stock != null ? Number(stock) : null,
            isAvailable: !!isAvailable,
            displayOrder: displayOrder != null && displayOrder !== '' ? Number(displayOrder) : null,
            hasVariants: Boolean(hasVariants),
            variantOptionLabel: variantOptionLabel || null,
            ...(Array.isArray(variants) ? { variants } : {}),
            description,
            shortDescription: shortDescription || null,
            specifications: Array.isArray(specifications) ? specifications : [],
            images,      // array of media ids
            coverCrop: coverCrop ?? null,
            categories,  // array of documentIds
            tags,        // array of documentIds
            publishedAt: publishedAt || null,
        },
    };

    try {
        const res = await fetch(`${STRAPI_URL}/api/products`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${session.user.jwt}`,
            },
            cache: 'no-store',
            body: JSON.stringify(strapiPayload),
        });

        const data = await res.json();

        if (!res.ok) {
            if (process.env.NODE_ENV === 'development') {
                console.error('[AdminProductsAPI] POST error:', JSON.stringify(data));
            }
            return NextResponse.json(
                { error: data?.error?.message || 'Strapi error' },
                { status: res.status }
            );
        }

        invalidateProductsCache();
        return NextResponse.json(data, { status: 201 });
    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}

import { getAdminProducts } from '@/lib/admin/adminProductsApi';

export async function GET(request) {
    const session = await getServerSession(authOptions);
    if (!session?.user?.jwt || session.user.role?.type !== 'administrator') {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const startParam = searchParams.get('start');
    const limitParam = searchParams.get('limit');
    const page = parseInt(searchParams.get('page') || '1', 10);
    const pageSize = parseInt(searchParams.get('pageSize') || '50', 10);
    const origin = (searchParams.get('origin') || '').trim();

    const options = (startParam !== null && limitParam !== null)
        ? { start: parseInt(startParam, 10), limit: parseInt(limitParam, 10), ...(origin ? { origin } : {}) }
        : { page, pageSize, ...(origin ? { origin } : {}) };

    try {
        const { products, meta, error } = await getAdminProducts(session.user.jwt, options);

        if (error) {
            return NextResponse.json({ error: 'Failed to fetch products' }, { status: 500 });
        }

        return NextResponse.json({ products, items: products, meta });
    } catch (error) {
        return NextResponse.json({ error: 'Server error' }, { status: 500 });
    }
}
