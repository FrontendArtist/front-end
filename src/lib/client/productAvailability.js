/**
 * Client-side helper to check live product availability on Add-to-Cart / Increment clicks.
 * Fails open on transient network/server errors so cart actions are not blocked;
 * checkout/cart validation remains authoritative.
 *
 * @param {{ slug?: string, documentId?: string, id?: string | number, variantId?: string | null }} [product]
 * @returns {Promise<{ available: boolean, stock: number | null, isAvailable: boolean, notFound?: boolean, fallback?: boolean }>}
 */
export async function checkProductAvailability({ slug, documentId, id, variantId } = {}) {
    const params = new URLSearchParams();
    if (typeof slug === 'string' && slug.trim()) {
        params.set('slug', slug.trim());
    } else if (typeof documentId === 'string' && documentId.trim()) {
        params.set('documentId', documentId.trim());
    } else if (id != null && String(id).trim()) {
        params.set('id', String(id).trim());
    } else {
        return { available: true, stock: null, isAvailable: true, fallback: true };
    }

    if (typeof variantId === 'string' && variantId.trim()) {
        params.set('variantId', variantId.trim().toLowerCase());
    }

    try {
        const res = await fetch(`/api/products/availability?${params.toString()}`, {
            cache: 'no-store',
        });
        if (!res.ok) {
            return { available: true, stock: null, isAvailable: true, fallback: true };
        }
        return await res.json();
    } catch {
        return { available: true, stock: null, isAvailable: true, fallback: true };
    }
}
