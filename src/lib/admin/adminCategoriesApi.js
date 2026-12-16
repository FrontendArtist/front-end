import { adminFetch } from './adminFetch';

export const CATEGORY_POPULATE_QUERY =
    'populate[image][fields][0]=url&populate[image][fields][1]=name&populate[image][fields][2]=id&populate[image][fields][3]=documentId&populate[parent][fields][0]=id&populate[parent][fields][1]=documentId&populate[parent][fields][2]=name&populate[parent][fields][3]=slug&populate[products][fields][0]=documentId';

export function normalizeAdminCategory(item, publishedMap = null) {
    if (!item) return null;
    const attrs = item.attributes || item;
    const docId = item.documentId || String(item.id);

    const rawImage = attrs.image?.data || attrs.image || null;
    const imageAttrs = rawImage ? (rawImage.attributes || rawImage) : null;
    const image = rawImage
        ? {
            id: rawImage.id,
            documentId: rawImage.documentId || String(rawImage.id),
            url: imageAttrs?.url || '',
            name: imageAttrs?.name || '',
        }
        : null;

    const rawParent = attrs.parent?.data || attrs.parent || null;
    const parentAttrs = rawParent ? (rawParent.attributes || rawParent) : null;
    const parentDocumentId = rawParent ? (rawParent.documentId || String(rawParent.id)) : null;

    const rawProducts = attrs.products?.data || attrs.products;
    let productsCount = 0;
    if (Array.isArray(rawProducts)) {
        productsCount = rawProducts.length;
    } else if (typeof rawProducts?.count === 'number') {
        productsCount = rawProducts.count;
    }

    const actualPublishedAt = publishedMap
        ? (publishedMap.get(docId) || null)
        : (attrs.publishedAt || null);

    return {
        id: item.id,
        documentId: docId,
        name: attrs.name || '',
        slug: attrs.slug || '',
        image,
        parentDocumentId,
        parentName: parentAttrs?.name || null,
        productsCount,
        publishedAt: actualPublishedAt,
        createdAt: attrs.createdAt || null,
        updatedAt: attrs.updatedAt || null,
    };
}

export async function getAdminCategoriesList(jwt) {
    const endpointDraft = `/api/categories?${CATEGORY_POPULATE_QUERY}&sort=createdAt:asc&pagination[limit]=500&status=draft`;
    const endpointPub = `/api/categories?fields[0]=documentId&fields[1]=publishedAt&pagination[limit]=500&status=published`;

    const [data, pubData] = await Promise.all([
        adminFetch(endpointDraft, jwt),
        adminFetch(endpointPub, jwt),
    ]);

    if (!data) return { categories: [], error: true };

    const publishedMap = new Map();
    if (pubData?.data && Array.isArray(pubData.data)) {
        pubData.data.forEach((c) => {
            const attrs = c.attributes || c;
            const docId = c.documentId || String(c.id);
            publishedMap.set(docId, attrs.publishedAt || attrs.createdAt || true);
        });
    }

    const categories = (data.data || [])
        .map((item) => normalizeAdminCategory(item, publishedMap))
        .filter(Boolean);

    return { categories, error: false };
}
