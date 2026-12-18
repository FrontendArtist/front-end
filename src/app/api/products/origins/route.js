import { NextResponse } from 'next/server';
import { getStrapiBaseUrl } from '@/lib/api';
import { pickShippingOrigin } from '@/lib/shippingOrigin';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

/**
 * POST /api/products/origins
 * Hydrates fresh `shippingOrigin` metadata for physical products/variants in the cart.
 */
export async function POST(request) {
    let body;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'درخواست نامعتبر است.' }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const items = Array.isArray(body?.items) ? body.items : [];
    if (items.length === 0) {
        return NextResponse.json({ origins: {} }, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (items.length > 100) {
        return NextResponse.json({ error: 'تعداد اقلام بیش از حد مجاز است.' }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const docIds = [...new Set(
        items.map((i) => String(i?.documentId || i?.externalId || '').trim()).filter(Boolean)
    )];
    const variantIds = [...new Set(
        items.map((i) => String(i?.variantId || i?.externalId || '').trim().toLowerCase()).filter(Boolean)
    )];

    const headers = {};
    if (process.env.STRAPI_API_TOKEN) {
        headers.Authorization = `Bearer ${process.env.STRAPI_API_TOKEN}`;
    }

    const origins = {};
    const baseUrl = getStrapiBaseUrl();

    try {
        // 1. Fetch by product documentId
        if (docIds.length > 0) {
            const params = new URLSearchParams({
                status: 'published',
                'fields[0]': 'documentId',
                'populate[shippingOrigin][fields][0]': 'originId',
                'populate[shippingOrigin][fields][1]': 'displayName',
                'populate[variants][fields][0]': 'integrationId',
                'pagination[pageSize]': '100',
            });
            docIds.forEach((id, idx) => params.set(`filters[documentId][$in][${idx}]`, id));

            const res = await fetch(`${baseUrl}/api/products?${params.toString()}`, {
                headers,
                cache: 'no-store',
                signal: request.signal,
            });
            if (res.ok) {
                const json = await res.json();
                for (const row of json?.data || []) {
                    const attrs = row.attributes || row;
                    const docId = row.documentId || attrs.documentId;
                    const origin = pickShippingOrigin(attrs.shippingOrigin);
                    if (!origin) continue;
                    if (docId) origins[String(docId)] = origin;
                    const rawVariants = attrs.variants?.data || attrs.variants || [];
                    if (Array.isArray(rawVariants)) {
                        for (const v of rawVariants) {
                            const vIntId = typeof v?.integrationId === 'string' ? v.integrationId.trim().toLowerCase() : '';
                            if (vIntId) origins[vIntId] = origin;
                        }
                    }
                }
            }
        }

        // 2. Fallback lookup for legacy variant items missing parent documentId
        const missingVariantIds = variantIds.filter((vid) => !origins[vid]);
        if (missingVariantIds.length > 0) {
            const params = new URLSearchParams({
                status: 'published',
                'fields[0]': 'documentId',
                'populate[shippingOrigin][fields][0]': 'originId',
                'populate[shippingOrigin][fields][1]': 'displayName',
                'populate[variants][fields][0]': 'integrationId',
                'pagination[pageSize]': '100',
            });
            missingVariantIds.forEach((vid, idx) => params.set(`filters[variants][integrationId][$in][${idx}]`, vid));

            const res = await fetch(`${baseUrl}/api/products?${params.toString()}`, {
                headers,
                cache: 'no-store',
                signal: request.signal,
            });
            if (res.ok) {
                const json = await res.json();
                for (const row of json?.data || []) {
                    const attrs = row.attributes || row;
                    const origin = pickShippingOrigin(attrs.shippingOrigin);
                    if (!origin) continue;
                    const rawVariants = attrs.variants?.data || attrs.variants || [];
                    if (Array.isArray(rawVariants)) {
                        for (const v of rawVariants) {
                            const vIntId = typeof v?.integrationId === 'string' ? v.integrationId.trim().toLowerCase() : '';
                            if (vIntId) origins[vIntId] = origin;
                        }
                    }
                }
            }
        }

        return NextResponse.json({ origins }, { status: 200, headers: NO_STORE_HEADERS });
    } catch (error) {
        if (error?.name === 'AbortError') {
            return NextResponse.json({ origins: {} }, { status: 200, headers: NO_STORE_HEADERS });
        }
        return NextResponse.json({ error: 'خطا در دریافت مبدا ارسال محصولات' }, { status: 502, headers: NO_STORE_HEADERS });
    }
}
