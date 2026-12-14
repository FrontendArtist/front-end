import {
  safeDecodeSegment,
  isPlaceholderImageUrl,
  resolveCanonicalProductPath,
  resolveAbsoluteProductImage,
  getProductPrimaryCategoryLink,
  buildProductMetadata,
  buildProductJsonLd,
  serializeJsonLd,
} from '../productPageHelpers';

describe('productPageHelpers', () => {
  test('safeDecodeSegment decodes valid URI segments and falls back on malformed ones', () => {
    expect(safeDecodeSegment('%D8%A2%D8%AF%D8%A7%D8%A8')).toBe('آداب');
    expect(safeDecodeSegment('%E0%A4%A')).toBe('%E0%A4%A');
  });

  test('isPlaceholderImageUrl identifies empty and placeholder paths', () => {
    expect(isPlaceholderImageUrl('')).toBe(true);
    expect(isPlaceholderImageUrl(null)).toBe(true);
    expect(isPlaceholderImageUrl('/images/forempties2.png')).toBe(true);
    expect(isPlaceholderImageUrl('/images/placeholder.png')).toBe(true);
    expect(isPlaceholderImageUrl('https://cdn.example.com/book.jpg')).toBe(false);
  });

  test('resolveCanonicalProductPath handles 3-level, 2-level, and uncategorized products', () => {
    expect(
      resolveCanonicalProductPath({
        slug: 'adab-solook',
        categories: [
          { slug: 'books', name: 'کتاب‌ها', parent: null },
          { slug: 'spiritual-books', name: 'کتاب‌های معنوی', parent: { slug: 'books', name: 'کتاب‌ها' } },
        ],
      })
    ).toMatchObject({
      categorySlug: 'books',
      subcategorySlug: 'spiritual-books',
      path: '/products/books/spiritual-books/adab-solook',
    });

    expect(
      resolveCanonicalProductPath({
        slug: 'rosary',
        categories: [{ slug: 'accessories', name: 'لوازم' }],
      })
    ).toMatchObject({
      categorySlug: 'accessories',
      subcategorySlug: null,
      path: '/products/accessories/rosary',
    });

    expect(
      resolveCanonicalProductPath({
        slug: 'standalone',
        categories: [],
      })
    ).toMatchObject({
      categorySlug: null,
      subcategorySlug: null,
      path: '/product/standalone',
    });
  });

  test('getProductPrimaryCategoryLink prefers subcategory over root category', () => {
    expect(
      getProductPrimaryCategoryLink({
        slug: 'book-1',
        categories: [
          { slug: 'spiritual', name: 'کتاب‌های معنوی', parent: { slug: 'books', name: 'کتاب‌ها' } },
        ],
      })
    ).toEqual({
      name: 'کتاب‌های معنوی',
      href: '/products/books/spiritual',
    });
  });

  test('resolveAbsoluteProductImage ignores placeholders and prefixes relative URLs', () => {
    expect(
      resolveAbsoluteProductImage({
        images: [{ url: '/images/forempties2.png' }],
        image: { url: '/images/placeholder.png' },
      })
    ).toBeNull();

    expect(
      resolveAbsoluteProductImage({
        images: [{ url: '/uploads/cover.jpg' }],
      })
    ).toMatch(/^https?:\/\/.+\/uploads\/cover\.jpg$/);
  });

  test('buildProductJsonLd converts Toman price to IRR (* 10), sets availability, and omits placeholder image', () => {
    const jsonLd = buildProductJsonLd({
      title: 'آداب سلوک قرآنی',
      slug: 'adab',
      shortDescription: 'توضیح کوتاه',
      price: { toman: 700000, noor: 700000 },
      stock: 4,
      isAvailable: true,
      discountPercent: 10,
      discountUntil: '2026-12-31T20:00:00.000Z',
      images: [{ url: '/images/forempties2.png' }],
      categories: [{ slug: 'spiritual', name: 'معنوی', parent: { slug: 'books', name: 'کتاب' } }],
    });

    expect(jsonLd.offers.priceCurrency).toBe('IRR');
    expect(jsonLd.offers.price).toBe(7000000);
    expect(jsonLd.offers.availability).toBe('https://schema.org/LimitedAvailability');
    expect(jsonLd.offers.priceValidUntil).toBe('2026-12-31T20:00:00.000Z');
    expect(jsonLd.image).toBeUndefined();
  });

  test('serializeJsonLd escapes < characters to prevent script breakout', () => {
    const serialized = serializeJsonLd({ name: '</script><script>alert(1)</script>' });
    expect(serialized).not.toContain('<');
    expect(serialized).toContain('\\u003c/script>');
  });

  test('buildProductMetadata returns canonical URL and omits placeholder OG images', () => {
    const meta = buildProductMetadata({
      title: 'کتاب نمونه',
      slug: 'sample-book',
      shortDescription: 'توضیح',
      images: [{ url: '/images/forempties2.png' }],
      categories: [{ slug: 'books', name: 'کتاب‌ها' }],
    });

    expect(meta.title).toBe('کتاب نمونه');
    expect(meta.alternates.canonical).toMatch(/\/products\/books\/sample-book$/);
    expect(meta.openGraph.images).toEqual([]);
  });

  test('buildProductJsonLd emits AggregateOffer for products with variants', () => {
    const jsonLd = buildProductJsonLd({
      title: 'پنیر محلی',
      slug: 'local-cheese',
      shortDescription: 'پنیر تازه',
      price: { toman: 100 },
      stock: 8,
      isAvailable: true,
      hasVariants: true,
      variants: [
        { title: '۱ کیلویی', price: { toman: 100 }, stock: 5, isAvailable: true },
        { title: '۳ کیلویی', price: { toman: 280 }, stock: 3, isAvailable: true },
      ],
      categories: [],
    });

    expect(jsonLd.offers['@type']).toBe('AggregateOffer');
    expect(jsonLd.offers.lowPrice).toBe(1000);
    expect(jsonLd.offers.highPrice).toBe(2800);
    expect(jsonLd.offers.offerCount).toBe(2);
    expect(jsonLd.offers.offers).toHaveLength(2);
    expect(jsonLd.offers.offers[0].name).toBe('پنیر محلی - ۱ کیلویی');
  });
});
