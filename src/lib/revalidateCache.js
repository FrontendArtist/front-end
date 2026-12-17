import { CACHE_TAGS, VALID_CACHE_TAGS } from './cacheTags';

const IMMEDIATE_EXPIRE_TAGS = new Set([CACHE_TAGS.products]);

/**
 * Invalidate Next.js cache tags.
 * Uses `{ expire: 0 }` for immediate-consistency tags (e.g. product stock) or when `immediate` is true,
 * and stale-while-revalidate ('max') for content tags.
 * Server-only helper (must not be imported by client component graphs).
 * @param {string[]} tags
 * @param {{ immediate?: boolean }} [options]
 */
export function invalidateCacheTags(tags, options = {}) {
  const { immediate = false } = options;
  for (const tag of tags) {
    if (VALID_CACHE_TAGS.has(tag)) {
      const profile = immediate || IMMEDIATE_EXPIRE_TAGS.has(tag) ? { expire: 0 } : 'max';
      try {
        const { revalidateTag } = require('next/cache');
        revalidateTag(tag, profile);
      } catch {
        // Ignore outside Next.js request/static-generation context (e.g. jsdom unit tests)
      }
    }
  }
}

/**
 * Immediately expire cached product queries so stock/availability changes reflect on the next request.
 */
export function invalidateProductsCache() {
  invalidateCacheTags([CACHE_TAGS.products], { immediate: true });
}

/**
 * Immediately expire cached category and product queries so category changes reflect on the next request.
 */
export function invalidateCategoriesCache() {
  invalidateCacheTags([CACHE_TAGS.categories, CACHE_TAGS.products], { immediate: true });
}
