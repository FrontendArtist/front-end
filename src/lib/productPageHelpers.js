import { SITE_URL } from '@/lib/constants';
import { getProductBreadcrumbs } from '@/lib/breadcrumbs';

const PLACEHOLDER_IMAGE_PATHS = new Set([
  '/images/forempties2.png',
  '/images/placeholder.png',
]);

/**
 * Safely decode a URL path segment without throwing on malformed percent-encoding.
 * @param {string} value
 * @returns {string}
 */
export function safeDecodeSegment(value) {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Check whether an image URL is empty or points to a known placeholder asset.
 * @param {string|null|undefined} url
 * @returns {boolean}
 */
export function isPlaceholderImageUrl(url) {
  if (typeof url !== 'string') return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  return PLACEHOLDER_IMAGE_PATHS.has(trimmed);
}

/**
 * Derive the canonical product route structure purely from product.categories.
 * @param {object|null|undefined} product
 * @returns {{
 *   categorySlug: string|null,
 *   subcategorySlug: string|null,
 *   category: object|null,
 *   subcategory: object|null,
 *   path: string
 * }}
 */
export function resolveCanonicalProductPath(product) {
  const slug = product?.slug || '';
  const categories = Array.isArray(product?.categories) ? product.categories : [];

  const subCat = categories.find((cat) => cat?.parent?.slug && cat?.slug);
  if (subCat) {
    return {
      categorySlug: subCat.parent.slug,
      subcategorySlug: subCat.slug,
      category: subCat.parent,
      subcategory: subCat,
      path: `/products/${subCat.parent.slug}/${subCat.slug}/${slug}`,
    };
  }

  const rootCat = categories.find((cat) => cat?.slug);
  if (rootCat) {
    return {
      categorySlug: rootCat.slug,
      subcategorySlug: null,
      category: rootCat,
      subcategory: null,
      path: `/products/${rootCat.slug}/${slug}`,
    };
  }

  return {
    categorySlug: null,
    subcategorySlug: null,
    category: null,
    subcategory: null,
    path: `/product/${slug}`,
  };
}

/**
 * Find the first non-placeholder product image URL and return it as an absolute URL.
 * @param {object|null|undefined} product
 * @returns {string|null}
 */
export function resolveAbsoluteProductImage(product) {
  if (!product) return null;

  const candidates = [];
  if (Array.isArray(product.images)) {
    for (const img of product.images) {
      if (img?.url) candidates.push(img.url);
    }
  }
  if (product.image?.url) {
    candidates.push(product.image.url);
  } else if (typeof product.image === 'string') {
    candidates.push(product.image);
  }

  const validUrl = candidates.find((url) => !isPlaceholderImageUrl(url));
  if (!validUrl) return null;

  const trimmed = validUrl.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  const baseUrl = SITE_URL.replace(/\/$/, '');
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${baseUrl}${cleanPath}`;
}

/**
 * Return the primary category link (preferring subcategory) for the product badge.
 * @param {object|null|undefined} product
 * @returns {{ name: string, href: string }|null}
 */
export function getProductPrimaryCategoryLink(product) {
  const { categorySlug, subcategorySlug, category, subcategory } = resolveCanonicalProductPath(product);

  if (subcategory && categorySlug && subcategorySlug) {
    return {
      name: subcategory.name || subcategory.title || subcategory.slug,
      href: `/products/${categorySlug}/${subcategorySlug}`,
    };
  }

  if (category && categorySlug) {
    return {
      name: category.name || category.title || category.slug,
      href: `/products/${categorySlug}`,
    };
  }

  return null;
}

/**
 * Build breadcrumb items from product.categories without fetching the full category tree.
 * @param {object} product
 * @returns {Array<{ label: string, href?: string, active?: boolean }>}
 */
export function buildProductBreadcrumbItems(product) {
  const { category, subcategory } = resolveCanonicalProductPath(product);
  return getProductBreadcrumbs({ category, subcategory, product });
}

/**
 * Build Next.js Metadata object with canonical URL and OpenGraph fields.
 * @param {object|null|undefined} product
 * @returns {object}
 */
export function buildProductMetadata(product) {
  if (!product) {
    return { title: 'محصول یافت نشد' };
  }

  const canonical = resolveCanonicalProductPath(product);
  const baseUrl = SITE_URL.replace(/\/$/, '');
  const canonicalUrl = `${baseUrl}${encodeURI(canonical.path)}`;
  const description = product.shortDescription || product.title;
  const absoluteImg = resolveAbsoluteProductImage(product);

  return {
    title: product.title,
    description,
    openGraph: {
      title: product.title,
      description,
      images: absoluteImg ? [{ url: absoluteImg }] : [],
      url: canonicalUrl,
      type: 'website',
    },
    alternates: {
      canonical: canonicalUrl,
    },
  };
}

/**
 * Build schema.org Product + Offer JSON-LD (price converted from Toman to IRR * 10).
 * @param {object} product
 * @returns {object}
 */
export function buildProductJsonLd(product) {
  const canonical = resolveCanonicalProductPath(product);
  const baseUrl = SITE_URL.replace(/\/$/, '');
  const pageUrl = `${baseUrl}${encodeURI(canonical.path)}`;
  const absoluteImg = resolveAbsoluteProductImage(product);

  const priceToman = typeof product.price === 'object'
    ? (Number(product.price?.toman) || 0)
    : (Number(product.price) || 0);

  let availability = 'https://schema.org/InStock';
  if (!product.isAvailable || product.stock === 0) {
    availability = 'https://schema.org/OutOfStock';
  } else if (product.stock > 0 && product.stock <= 10) {
    availability = 'https://schema.org/LimitedAvailability';
  }

  let offers;
  if (product.hasVariants && Array.isArray(product.variants) && product.variants.length > 0) {
    const variantOffers = product.variants.map((v) => {
      const vPriceToman = typeof v.price === 'object'
        ? (Number(v.price?.toman ?? v.price?.noor) || 0)
        : (Number(v.priceNoor ?? v.price) || 0);
      let vAvailability = 'https://schema.org/InStock';
      if (!v.isAvailable || v.stock === 0) {
        vAvailability = 'https://schema.org/OutOfStock';
      } else if (v.stock > 0 && v.stock <= 10) {
        vAvailability = 'https://schema.org/LimitedAvailability';
      }
      const offer = {
        '@type': 'Offer',
        name: v.title ? `${product.title} - ${v.title}` : product.title,
        priceCurrency: 'IRR',
        price: Math.round(vPriceToman * 10),
        availability: vAvailability,
        url: pageUrl,
        itemCondition: 'https://schema.org/NewCondition',
      };
      if (product.discountPercent > 0 && product.discountUntil) {
        offer.priceValidUntil = product.discountUntil;
      }
      return offer;
    });
    const irrPrices = variantOffers.map((o) => o.price);
    offers = {
      '@type': 'AggregateOffer',
      priceCurrency: 'IRR',
      lowPrice: Math.min(...irrPrices),
      highPrice: Math.max(...irrPrices),
      offerCount: variantOffers.length,
      availability,
      url: pageUrl,
      offers: variantOffers,
    };
  } else {
    offers = {
      '@type': 'Offer',
      priceCurrency: 'IRR',
      price: Math.round(priceToman * 10),
      availability,
      url: pageUrl,
      itemCondition: 'https://schema.org/NewCondition',
    };

    if (product.discountPercent > 0 && product.discountUntil) {
      offers.priceValidUntil = product.discountUntil;
    }
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.shortDescription || '',
    url: pageUrl,
    offers,
  };

  if (absoluteImg) {
    jsonLd.image = absoluteImg;
  }

  return jsonLd;
}

/**
 * Safely serialize JSON-LD for inline script tags by escaping '<'.
 * @param {object} jsonLd
 * @returns {string}
 */
export function serializeJsonLd(jsonLd) {
  return JSON.stringify(jsonLd).replace(/</g, '\\u003c');
}
