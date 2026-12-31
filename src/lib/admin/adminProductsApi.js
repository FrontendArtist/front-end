import { adminFetch } from './adminFetch';
import { fetchPublishedMapForItems } from './adminPublishedMap';
import { getCatalogShippingOrigins } from '@/lib/productsApi';

export async function getTotalProductsCount(jwt) {
    const data = await adminFetch('/api/products?pagination[limit]=1', jwt);
    return data?.meta?.pagination?.total ?? null;
}

export async function getAdminProducts(jwt, { page = 1, pageSize = 50, start, limit, origin } = {}) {
    const paginationQuery = (start !== undefined && limit !== undefined)
        ? `pagination[start]=${start}&pagination[limit]=${limit}`
        : `pagination[page]=${page}&pagination[pageSize]=${pageSize}`;

    const originFilter = (typeof origin === 'string' && origin.trim())
        ? `&filters[shippingOrigin][originId][$eq]=${encodeURIComponent(origin.trim())}`
        : '';

    const endpointDraft =
        `/api/products?populate[images][fields][0]=url&populate[images][fields][1]=name&populate[images][fields][2]=id&populate[images][fields][3]=documentId&populate[categories][fields][0]=name&populate[categories][fields][1]=documentId&populate[tags][fields][0]=name&populate[tags][fields][1]=documentId&populate[variants][fields][0]=integrationId&populate[variants][fields][1]=title&populate[variants][fields][2]=price&populate[variants][fields][3]=stock&populate[shippingOrigin][fields][0]=originId&populate[shippingOrigin][fields][1]=displayName&sort=createdAt:desc&${paginationQuery}${originFilter}&status=draft`;

    const data = await adminFetch(endpointDraft, jwt);

    if (!data) return { products: [], meta: null, error: true };

    const publishedMap = await fetchPublishedMapForItems('/api/products', data.data, jwt);

    const products = (data.data || []).map((item) => {
        const attrs = item.attributes || item;
        const docId = item.documentId || String(item.id);
        const actualPublishedAt = publishedMap.get(docId) || null;

        const rawImages = attrs.images?.data || attrs.images || [];
        const images = rawImages.map((img) => {
            const imgAttrs = img.attributes || img;
            return {
                id: img.id,
                documentId: img.documentId || String(img.id),
                url: imgAttrs.url,
                name: imgAttrs.name,
            };
        });

        const rawCats = attrs.categories?.data || attrs.categories || [];
        const categories = rawCats.map((c) => {
            const cAttrs = c.attributes || c;
            return {
                id: c.id,
                documentId: c.documentId || String(c.id),
                name: cAttrs.name,
            };
        });

        const rawTags = attrs.tags?.data || attrs.tags || [];
        const tags = rawTags.map((t) => {
            const tAttrs = t.attributes || t;
            return {
                id: t.id,
                documentId: t.documentId || String(t.id),
                name: tAttrs.name,
            };
        });

        const rawShippingOrigin = attrs.shippingOrigin?.data || attrs.shippingOrigin || null;
        const shippingOrigin = rawShippingOrigin
            ? (() => {
                const soAttrs = rawShippingOrigin.attributes || rawShippingOrigin;
                return {
                    id: rawShippingOrigin.id,
                    documentId: rawShippingOrigin.documentId || String(rawShippingOrigin.id),
                    originId: soAttrs.originId || '',
                    displayName: soAttrs.displayName || soAttrs.originId || '',
                };
            })()
            : null;

        return {
            id: item.id,
            documentId: docId,
            title: attrs.title,
            slug: attrs.slug,
            price: attrs.price ?? null,
            discountPercent: attrs.discountPercent ?? 0,
            stock: attrs.stock ?? null,
            isAvailable: attrs.isAvailable ?? false,
            hasVariants: Boolean(attrs.hasVariants),
            variants: Array.isArray(attrs.variants) ? attrs.variants : [],
            shippingOrigin,
            displayOrder: attrs.displayOrder ?? null,
            viewCount: attrs.viewCount ?? 0,
            inStock: attrs.inStock ?? true,
            publishedAt: actualPublishedAt,
            images,
            categories,
            tags,
        };
    });

    return { products, meta: data.meta || null, error: false };
}

export async function getAdminProductById(documentId, jwt) {
    const endpointDraft =
        `/api/products/${documentId}?populate[images]=true&populate[categories]=true&populate[tags]=true&populate[variants]=true&populate[shippingOrigin][populate][city]=true&populate[comments][fields][0]=name&populate[comments][fields][1]=content&populate[comments][fields][2]=rating&populate[comments][fields][3]=isApproved&populate[comments][fields][4]=createdAt&status=draft`;
    const endpointPub = `/api/products/${documentId}?fields[0]=publishedAt&status=published`;

    const [data, pubRes] = await Promise.all([
        adminFetch(endpointDraft, jwt),
        adminFetch(endpointPub, jwt),
    ]);

    if (!data) return { product: null, error: true };

    const item = data.data || data;
    const attrs = item.attributes || item;

    const pubItem = pubRes?.data || pubRes;
    const pubAttrs = pubItem?.attributes || pubItem;
    const actualPublishedAt = pubAttrs?.publishedAt || null;

    const rawImages = attrs.images?.data || attrs.images || [];
    const images = rawImages.map((img) => {
        const imgAttrs = img.attributes || img;
        return {
            id: img.id,
            documentId: img.documentId || String(img.id),
            url: imgAttrs.url,
            name: imgAttrs.name,
        };
    });

    const rawCats = attrs.categories?.data || attrs.categories || [];
    const categories = rawCats.map((c) => {
        const cAttrs = c.attributes || c;
        return { id: c.id, documentId: c.documentId || String(c.id), name: cAttrs.name };
    });

    const rawTags = attrs.tags?.data || attrs.tags || [];
    const tags = rawTags.map((t) => {
        const tAttrs = t.attributes || t;
        return { id: t.id, documentId: t.documentId || String(t.id), name: tAttrs.name };
    });

    const rawShippingOrigin = attrs.shippingOrigin?.data || attrs.shippingOrigin || null;
    const shippingOrigin = rawShippingOrigin
        ? (() => {
            const soAttrs = rawShippingOrigin.attributes || rawShippingOrigin;
            const cityObj = soAttrs.city?.data || soAttrs.city || null;
            const cityAttrs = cityObj ? (cityObj.attributes || cityObj) : null;
            return {
                id: rawShippingOrigin.id,
                documentId: rawShippingOrigin.documentId || String(rawShippingOrigin.id),
                originId: soAttrs.originId || '',
                displayName: soAttrs.displayName || soAttrs.originId || '',
                cityName: cityAttrs?.name || '',
            };
        })()
        : null;

    const rawComments = attrs.comments?.data || attrs.comments || [];
    const comments = Array.isArray(rawComments)
        ? rawComments.map((cm) => {
            const cmAttrs = cm.attributes || cm;
            return {
                id: cm.id,
                documentId: cm.documentId || String(cm.id),
                name: cmAttrs.name || 'سالک',
                content: cmAttrs.content || '',
                rating: cmAttrs.rating ?? null,
                isApproved: Boolean(cmAttrs.isApproved),
                createdAt: cmAttrs.createdAt || null,
            };
        })
        : [];

    const product = {
        id: item.id,
        documentId: item.documentId || String(item.id),
        title: attrs.title,
        slug: attrs.slug,
        price: attrs.price ?? null,
        purchasePrice: attrs.purchasePrice ?? null,
        purchasePriceCurrency: attrs.purchasePriceCurrency || 'IRR',
        discountPercent: attrs.discountPercent ?? 0,
        discountUntil: attrs.discountUntil || null,
        weight: attrs.weight ?? null,
        boxTypeId: attrs.boxTypeId || '',
        isFragile: Boolean(attrs.isFragile),
        shippingOrigin,
        stock: attrs.stock ?? null,
        isAvailable: attrs.isAvailable ?? false,
        hasVariants: Boolean(attrs.hasVariants),
        variantOptionLabel: attrs.variantOptionLabel || '',
        variants: Array.isArray(attrs.variants) ? attrs.variants : [],
        displayOrder: attrs.displayOrder ?? null,
        viewCount: attrs.viewCount ?? 0,
        inStock: attrs.inStock ?? true,
        description: attrs.description,
        shortDescription: attrs.shortDescription || '',
        specifications: Array.isArray(attrs.specifications) ? attrs.specifications : [],
        publishedAt: actualPublishedAt,
        images,
        coverCrop: attrs.coverCrop || null,
        categories,
        tags,
        comments,
        lastEditedBy: attrs.lastEditedBy || null,
    };

    return { product, error: false };
}

export async function getAdminCategories(jwt) {
    const data = await adminFetch('/api/categories?fields[0]=name&fields[1]=slug&fields[2]=documentId&pagination[limit]=200', jwt);
    if (!data) return [];
    return (data.data || []).map((c) => {
        const attrs = c.attributes || c;
        return { id: c.id, documentId: c.documentId || String(c.id), name: attrs.name };
    });
}

export async function getAdminTags(jwt) {
    const data = await adminFetch('/api/tags?fields[0]=name&fields[1]=documentId&pagination[limit]=200', jwt);
    if (!data) return [];
    return (data.data || []).map((t) => {
        const attrs = t.attributes || t;
        return { id: t.id, documentId: t.documentId || String(t.id), name: attrs.name };
    });
}

export async function getAdminShippingOrigins(jwt) {
    const [data, catalogOrigins] = await Promise.all([
        adminFetch(
            '/api/shipping-origins?populate[city][fields][0]=name&populate[city][fields][1]=externalId&pagination[limit]=100&sort=id:asc',
            jwt
        ),
        getCatalogShippingOrigins({ revalidate: 0 }),
    ]);
    if (!data) return [];

    const regionByOriginId = new Map();
    for (const item of catalogOrigins) {
        if (item.originId && item.regionCode) {
            regionByOriginId.set(item.originId, {
                regionCode: item.regionCode,
                regionDisplayName: item.regionDisplayName || item.regionCode,
            });
        }
    }

    return (data.data || []).map((o) => {
        const attrs = o.attributes || o;
        const cityObj = attrs.city?.data || attrs.city || null;
        const cityAttrs = cityObj ? (cityObj.attributes || cityObj) : null;
        const originId = attrs.originId || '';
        const region = regionByOriginId.get(originId) || null;
        return {
            id: o.id,
            documentId: o.documentId || String(o.id),
            originId,
            displayName: attrs.displayName || originId || '',
            cityName: cityAttrs?.name || '',
            regionCode: region?.regionCode || '',
            regionDisplayName: region?.regionDisplayName || '',
        };
    });
}

export async function getAdminSortableProducts(jwt) {
    const endpointDraft =
        '/api/products?populate[images][fields][0]=url&populate[images][fields][1]=name&populate[categories][fields][0]=name&populate[variants][fields][0]=stock&populate[variants][fields][1]=isAvailable&populate[variants][fields][2]=price&sort[0]=displayOrder:asc&sort[1]=createdAt:desc&pagination[limit]=500&status=draft';

    const data = await adminFetch(endpointDraft, jwt);

    if (!data) return { products: [], error: true };

    const publishedMap = await fetchPublishedMapForItems('/api/products', data.data, jwt);

    const products = (data.data || []).map((item) => {
        const attrs = item.attributes || item;
        const docId = item.documentId || String(item.id);
        const rawImages = attrs.images?.data || attrs.images || [];
        const images = rawImages.map((img) => {
            const imgAttrs = img.attributes || img;
            return {
                id: img.id,
                documentId: img.documentId || String(img.id),
                url: imgAttrs.url,
                name: imgAttrs.name,
            };
        });
        const rawCats = attrs.categories?.data || attrs.categories || [];
        const categories = rawCats.map((c) => {
            const cAttrs = c.attributes || c;
            return {
                id: c.id,
                documentId: c.documentId || String(c.id),
                name: cAttrs.name,
            };
        });

        const baseIsAvailable = attrs.isAvailable !== false;
        const variants = Array.isArray(attrs.variants) ? attrs.variants : [];
        let inStock;
        if (attrs.hasVariants === true && variants.length > 0) {
            inStock = Boolean(
                baseIsAvailable &&
                variants.some((v) => v && v.isAvailable !== false && Number(v.stock ?? 0) > 0)
            );
        } else {
            inStock = Boolean(baseIsAvailable && Number(attrs.stock ?? 0) > 0);
        }

        return {
            id: item.id,
            documentId: docId,
            title: attrs.title || '',
            slug: attrs.slug || '',
            displayOrder: attrs.displayOrder ?? null,
            viewCount: Number(attrs.viewCount ?? 0) || 0,
            stock: attrs.stock ?? 0,
            isAvailable: baseIsAvailable,
            inStock,
            hasVariants: Boolean(attrs.hasVariants),
            publishedAt: publishedMap.get(docId) || null,
            images,
            categories,
        };
    });

    return { products, error: false };
}

export async function getAdminProductOptions(jwt) {
    const raw = await adminFetch('/api/products?fields[0]=title&fields[1]=slug&status=published&pagination[limit]=200', jwt);
    if (!raw?.data) return [];
    return raw.data.map((item) => {
        const attrs = item.attributes || item;
        return {
            id: item.id,
            documentId: item.documentId || String(item.id),
            title: attrs.title || '',
            slug: attrs.slug || '',
        };
    });
}
