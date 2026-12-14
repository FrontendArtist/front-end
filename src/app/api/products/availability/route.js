import { NextResponse } from 'next/server';
import { getStrapiBaseUrl } from '@/lib/api';
import { invalidateProductsCache } from '@/lib/revalidateCache';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

/**
 * GET /api/products/availability?slug=... | documentId=... | id=...
 * Lightweight live stock check (no populate, no-store) invoked only when a user clicks Add to Cart / Increment.
 * Also self-heals the Next.js product cache when an out-of-stock or unpublished product is detected.
 */
export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const slug = (searchParams.get('slug') || '').trim();
        const documentId = (searchParams.get('documentId') || '').trim();
        const rawId = (searchParams.get('id') || '').trim();
        const variantId = (searchParams.get('variantId') || '').trim().toLowerCase();

        let filterParam = '';
        if (slug) {
            filterParam = `filters[slug][$eq]=${encodeURIComponent(slug)}`;
        } else if (documentId) {
            filterParam = `filters[documentId][$eq]=${encodeURIComponent(documentId)}`;
        } else if (rawId && /^\d+$/.test(rawId)) {
            filterParam = `filters[id][$eq]=${encodeURIComponent(rawId)}`;
        }

        if (!filterParam) {
            return NextResponse.json(
                { error: 'شناسه محصول الزامی است.' },
                { status: 400, headers: NO_STORE_HEADERS }
            );
        }

        const variantQuery = variantId
            ? '&fields[2]=hasVariants&populate[variants][fields][0]=integrationId&populate[variants][fields][1]=stock&populate[variants][fields][2]=isAvailable'
            : '';
        const strapiUrl = `${getStrapiBaseUrl()}/api/products?${filterParam}&status=published&fields[0]=stock&fields[1]=isAvailable${variantQuery}&pagination[pageSize]=1`;
        const headers = {};
        if (process.env.STRAPI_API_TOKEN) {
            headers.Authorization = `Bearer ${process.env.STRAPI_API_TOKEN}`;
        }

        const res = await fetch(strapiUrl, { headers, cache: 'no-store' });
        if (!res.ok) {
            return NextResponse.json(
                { error: 'خطا در بررسی موجودی محصول' },
                { status: 502, headers: NO_STORE_HEADERS }
            );
        }

        const json = await res.json();
        const item = Array.isArray(json?.data) ? json.data[0] : null;
        if (!item) {
            invalidateProductsCache();
            return NextResponse.json(
                { available: false, stock: 0, isAvailable: false, notFound: true },
                { status: 200, headers: NO_STORE_HEADERS }
            );
        }

        const attrs = item.attributes || item;
        const parentAvailable = attrs.isAvailable !== false;

        if (variantId) {
            const rawVariants = Array.isArray(attrs.variants) ? attrs.variants : [];
            const matchedVariant = attrs.hasVariants === false
                ? null
                : rawVariants.find(
                    (v) => typeof v?.integrationId === 'string' && v.integrationId.trim().toLowerCase() === variantId
                );
            if (!matchedVariant) {
                invalidateProductsCache();
                return NextResponse.json(
                    { available: false, stock: 0, isAvailable: false, notFound: true },
                    { status: 200, headers: NO_STORE_HEADERS }
                );
            }
            const rawVarStock = matchedVariant.stock;
            const stock = typeof rawVarStock === 'number'
                ? rawVarStock
                : (rawVarStock != null && Number.isFinite(Number(rawVarStock)) ? Number(rawVarStock) : null);
            const isAvailable = parentAvailable && matchedVariant.isAvailable !== false;
            const available = isAvailable && (stock === null || stock > 0);
            if (!available) {
                invalidateProductsCache();
            }
            return NextResponse.json(
                { available, stock, isAvailable },
                { status: 200, headers: NO_STORE_HEADERS }
            );
        }

        const rawStock = attrs.stock;
        const stock = typeof rawStock === 'number'
            ? rawStock
            : (rawStock != null && Number.isFinite(Number(rawStock)) ? Number(rawStock) : null);
        const isAvailable = parentAvailable;
        const available = isAvailable && (stock === null || stock > 0);

        if (!available) {
            invalidateProductsCache();
        }

        return NextResponse.json(
            { available, stock, isAvailable },
            { status: 200, headers: NO_STORE_HEADERS }
        );
    } catch {
        return NextResponse.json(
            { error: 'خطا در بررسی موجودی محصول' },
            { status: 502, headers: NO_STORE_HEADERS }
        );
    }
}
