import { adminFetch } from './adminFetch';

const CHUNK_SIZE = 100;

/**
 * Fetches publishedAt status only for the given draft items' documentIds (chunked by 100 to respect Strapi maxLimit).
 * Avoids scanning 500 rows on every admin page load and works accurately beyond 100 published items.
 *
 * @param {string} resourcePath e.g. '/api/products'
 * @param {Array<object>} items raw Strapi draft items
 * @param {string} jwt admin JWT
 * @param {{ requirePublishedAt?: boolean }} [options]
 * @returns {Promise<Map<string, string|boolean>>}
 */
export async function fetchPublishedMapForItems(resourcePath, items, jwt, { requirePublishedAt = false } = {}) {
    const publishedMap = new Map();
    if (!Array.isArray(items) || items.length === 0) {
        return publishedMap;
    }

    const docIds = [
        ...new Set(
            items
                .map((item) => item?.documentId || (item?.id != null ? String(item.id) : ''))
                .filter(Boolean)
        ),
    ];

    if (docIds.length === 0) {
        return publishedMap;
    }

    const chunks = [];
    for (let i = 0; i < docIds.length; i += CHUNK_SIZE) {
        chunks.push(docIds.slice(i, i + CHUNK_SIZE));
    }

    const responses = await Promise.all(
        chunks.map((chunk) => {
            const params = new URLSearchParams({
                'fields[0]': 'documentId',
                'fields[1]': 'publishedAt',
                'pagination[limit]': String(chunk.length),
                status: 'published',
            });
            chunk.forEach((id, idx) => {
                params.set(`filters[documentId][$in][${idx}]`, id);
            });
            return adminFetch(`${resourcePath}?${params.toString()}`, jwt);
        })
    );

    for (const pubData of responses) {
        if (pubData?.data && Array.isArray(pubData.data)) {
            for (const row of pubData.data) {
                const attrs = row.attributes || row;
                const docId = row.documentId || String(row.id);
                if (requirePublishedAt) {
                    if (attrs.publishedAt) {
                        publishedMap.set(docId, attrs.publishedAt);
                    }
                } else {
                    publishedMap.set(docId, attrs.publishedAt || attrs.createdAt || true);
                }
            }
        }
    }

    return publishedMap;
}
