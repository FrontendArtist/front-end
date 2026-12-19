import {
  DEFAULT_PRODUCT_SORT,
  PRODUCT_SORT_OPTIONS,
  normalizeProductSort,
  getStrapiSortParams,
  appendStrapiSortParams,
} from '../productSort';

describe('productSort utilities', () => {
  test('exposes the 5 expected sort options with featured as default', () => {
    expect(DEFAULT_PRODUCT_SORT).toBe('featured');
    expect(PRODUCT_SORT_OPTIONS.map((o) => o.value)).toEqual([
      'featured',
      'newest',
      'popular',
      'price_asc',
      'price_desc',
    ]);
  });

  test('normalizeProductSort maps legacy values and falls back on unknown inputs', () => {
    expect(normalizeProductSort('createdAt:desc')).toBe('newest');
    expect(normalizeProductSort('price:asc')).toBe('price_asc');
    expect(normalizeProductSort('price:desc')).toBe('price_desc');
    expect(normalizeProductSort('popular')).toBe('popular');
    expect(normalizeProductSort('unknown_field:asc')).toBe('featured');
    expect(normalizeProductSort('')).toBe('featured');
    expect(normalizeProductSort(null)).toBe('featured');
  });

  test('every sort mode puts inStock:desc first', () => {
    for (const option of PRODUCT_SORT_OPTIONS) {
      const params = getStrapiSortParams(option.value);
      expect(params[0]).toBe('inStock:desc');
    }
    expect(getStrapiSortParams('featured')).toEqual([
      'inStock:desc',
      'displayOrder:asc',
      'createdAt:desc',
    ]);
    expect(getStrapiSortParams('popular')).toEqual([
      'inStock:desc',
      'viewCount:desc',
      'createdAt:desc',
    ]);
    expect(getStrapiSortParams('price_asc')).toEqual([
      'inStock:desc',
      'effectivePrice:asc',
      'createdAt:desc',
    ]);
    expect(getStrapiSortParams('price_desc')).toEqual([
      'inStock:desc',
      'effectivePrice:desc',
      'createdAt:desc',
    ]);
  });

  test('appendStrapiSortParams sets indexed sort query keys', () => {
    const sp = new URLSearchParams();
    appendStrapiSortParams(sp, 'featured');
    expect(sp.get('sort[0]')).toBe('inStock:desc');
    expect(sp.get('sort[1]')).toBe('displayOrder:asc');
    expect(sp.get('sort[2]')).toBe('createdAt:desc');
  });
});
