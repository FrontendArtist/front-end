/**
 * Storefront product sorting utilities (single source of truth).
 *
 * Out-of-stock products are ALWAYS pushed to the end (`inStock:desc`)
 * in every sort mode.
 */

export const DEFAULT_PRODUCT_SORT = 'featured';

export const PRODUCT_SORT_OPTIONS = [
  { value: 'featured', label: 'پیشنهادی' },
  { value: 'newest', label: 'جدیدترین' },
  { value: 'popular', label: 'پربازدیدترین' },
  { value: 'price_asc', label: 'ارزان‌ترین' },
  { value: 'price_desc', label: 'گران‌ترین' },
];

const VALID_SORT_KEYS = new Set(PRODUCT_SORT_OPTIONS.map((opt) => opt.value));

const LEGACY_SORT_MAP = {
  'createdAt:desc': 'newest',
  'price:asc': 'price_asc',
  'price:desc': 'price_desc',
};

const STRAPI_SORT_MAP = {
  featured: ['inStock:desc', 'displayOrder:asc', 'createdAt:desc'],
  newest: ['inStock:desc', 'createdAt:desc'],
  popular: ['inStock:desc', 'viewCount:desc', 'createdAt:desc'],
  price_asc: ['inStock:desc', 'effectivePrice:asc', 'createdAt:desc'],
  price_desc: ['inStock:desc', 'effectivePrice:desc', 'createdAt:desc'],
};

/**
 * Normalizes and whitelists a sort query value from URL or API input.
 * @param {string | null | undefined} rawSort
 * @returns {'featured' | 'newest' | 'popular' | 'price_asc' | 'price_desc'}
 */
export function normalizeProductSort(rawSort) {
  if (typeof rawSort !== 'string') return DEFAULT_PRODUCT_SORT;
  const trimmed = rawSort.trim();
  if (VALID_SORT_KEYS.has(trimmed)) return trimmed;
  if (Object.prototype.hasOwnProperty.call(LEGACY_SORT_MAP, trimmed)) {
    return LEGACY_SORT_MAP[trimmed];
  }
  return DEFAULT_PRODUCT_SORT;
}

/**
 * Returns the ordered Strapi v5 multi-sort array for a sort key.
 * @param {string | null | undefined} sortKey
 * @returns {string[]}
 */
export function getStrapiSortParams(sortKey) {
  const normalized = normalizeProductSort(sortKey);
  return STRAPI_SORT_MAP[normalized] || STRAPI_SORT_MAP[DEFAULT_PRODUCT_SORT];
}

/**
 * Appends Strapi v5 `sort[0]`, `sort[1]`, ... entries onto a URLSearchParams instance.
 * @param {URLSearchParams} searchParams
 * @param {string | null | undefined} sortKey
 * @returns {URLSearchParams}
 */
export function appendStrapiSortParams(searchParams, sortKey) {
  const sortList = getStrapiSortParams(sortKey);
  sortList.forEach((expr, idx) => {
    searchParams.set(`sort[${idx}]`, expr);
  });
  return searchParams;
}
