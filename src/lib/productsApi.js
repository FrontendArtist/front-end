/**
 * Products API - Safe Mode
 * @module lib/productsApi
 */

import { apiClient } from './apiClient';
import { formatStrapiProducts } from './strapiUtils';
import { withErrorHandling } from './apiErrorHandler';
import { PRODUCTS_PAGE_SIZE } from './constants';
import { CACHE_TAGS } from './cacheTags';
import { DEFAULT_PRODUCT_SORT, appendStrapiSortParams } from './productSort';
import { BYEMONEY_API_URL } from './byeMoneySync';

const PRODUCT_CACHE_OPTIONS = { next: { revalidate: 3600, tags: [CACHE_TAGS.products] } };
const PRODUCT_CARD_PARAMS = {
  'fields[0]': 'title',
  'fields[1]': 'slug',
  'fields[2]': 'price',
  'fields[3]': 'discountPercent',
  'fields[4]': 'discountUntil',
  'fields[5]': 'description',
  'fields[6]': 'shortDescription',
  'fields[7]': 'stock',
  'fields[8]': 'isAvailable',
  'fields[9]': 'hasVariants',
  'fields[10]': 'variantOptionLabel',
  'fields[11]': 'displayOrder',
  'fields[12]': 'viewCount',
  'fields[13]': 'inStock',
  'fields[14]': 'effectivePrice',
  'fields[15]': 'coverCrop',
  'populate[variants][fields][0]': 'integrationId',
  'populate[variants][fields][1]': 'title',
  'populate[variants][fields][2]': 'price',
  'populate[variants][fields][3]': 'stock',
  'populate[variants][fields][4]': 'isAvailable',
  'populate[variants][fields][5]': 'isDefault',
  'populate[variants][fields][6]': 'weight',
  'populate[categories][fields][0]': 'slug',
  'populate[categories][fields][1]': 'name',
  'populate[categories][populate][parent][fields][0]': 'slug',
  'populate[categories][populate][parent][fields][1]': 'name',
  'populate[images][fields][0]': 'url',
  'populate[images][fields][1]': 'alternativeText',
  'populate[images][fields][2]': 'name',
  'populate[images][fields][3]': 'formats',
  'populate[shippingOrigin][fields][0]': 'originId',
  'populate[shippingOrigin][fields][1]': 'displayName',
};
const PRODUCT_CARD_QUERY = new URLSearchParams(PRODUCT_CARD_PARAMS).toString();

/**
 * واکشی تمام محصولات از Strapi (فیلدهای سبک برای sitemap)
 */
export async function getAllProducts() {
  return withErrorHandling(
    async () => {
      const response = await apiClient(
        '/api/products?status=published&fields[0]=title&fields[1]=slug&fields[2]=updatedAt&fields[3]=createdAt&populate[categories][fields][0]=slug&populate[categories][populate][parent][fields][0]=slug&pagination[pageSize]=200',
        PRODUCT_CACHE_OPTIONS
      );
      return formatStrapiProducts(response);
    },
    'واکشی محصولات',
    []
  );
}

/**
 * واکشی یک محصول خاص با استفاده از slug
 * populate شامل تمام فیلدهای مورد نیاز صفحه تکی محصول
 */
export async function getProductBySlug(slug) {
  return withErrorHandling(
    async () => {
      const response = await apiClient(
        `/api/products?status=published&filters[slug][$eq]=${encodeURIComponent(slug)}&populate[categories][populate]=parent&populate[images]=true&populate[variants]=true&populate[shippingOrigin][fields][0]=originId&populate[shippingOrigin][fields][1]=displayName`,
        PRODUCT_CACHE_OPTIONS
      );
      const formattedProducts = formatStrapiProducts(response);
      return formattedProducts[0] || null;
    },
    `واکشی محصول با slug "${slug}"`,
    null
  );
}

/**
 * یافتن مسیر Canonical
 */
export async function getProductCategoryPath(slug) {
  return withErrorHandling(
    async () => {
      const res = await apiClient(
        `/api/products?status=published&filters[slug][$eq]=${encodeURIComponent(slug)}&fields[0]=slug&populate[categories][fields][0]=slug&populate[categories][populate][parent][fields][0]=slug`,
        PRODUCT_CACHE_OPTIONS
      );

      const raw = res?.data?.[0] || null;
      if (!raw) return null;

      const base = raw?.attributes || raw;
      const cats = base?.categories?.data || base?.categories || [];

      if (!cats.length) {
        return { categorySlug: null, subcategorySlug: null, productSlug: slug };
      }

      // نرمال‌سازی
      const normalizedCats = cats.map(c => {
        const attrs = c.attributes || c;
        const parentAttrs = attrs.parent?.data?.attributes || attrs.parent || null;
        return { ...attrs, parent: parentAttrs };
      });

      // اولویت 1: اولین دسته‌ای که parent دارد (زیردسته)
      const deepCat = normalizedCats.find(c => c.parent?.slug);
      if (deepCat) {
        return { categorySlug: deepCat.parent.slug, subcategorySlug: deepCat.slug, productSlug: slug };
      }

      // اولویت 2: Fallback
      const firstCat = normalizedCats[0];
      return { categorySlug: firstCat.slug, subcategorySlug: null, productSlug: slug };
    },
    'استخراج مسیر دسته',
    null
  );
}

/**
 * واکشی محصولات برای صفحه اصلی
 */
export async function getProducts({ limit = 4, sort = DEFAULT_PRODUCT_SORT } = {}) {
  return withErrorHandling(
    async () => {
      const params = new URLSearchParams({
        status: 'published',
        ...PRODUCT_CARD_PARAMS,
        'pagination[limit]': String(limit),
      });
      appendStrapiSortParams(params, sort);
      const response = await apiClient(
        `/api/products?${params.toString()}`,
        PRODUCT_CACHE_OPTIONS
      );
      return formatStrapiProducts(response);
    },
    'واکشی محصولات',
    []
  );
}

/**
 * استخراج فهرست یکتای مناطق ارسال از کاتالوگ عمومی بای‌مانی
 */
export function extractShippingRegions(catalogOrigins = []) {
  const byCode = new Map();
  for (const item of Array.isArray(catalogOrigins) ? catalogOrigins : []) {
    const code = typeof item?.regionCode === 'string' ? item.regionCode.trim() : '';
    const label = typeof item?.regionDisplayName === 'string' ? item.regionDisplayName.trim() : code;
    if (code && !byCode.has(code)) {
      byCode.set(code, { code, label: label || code });
    }
  }
  return Array.from(byCode.values()).sort((a, b) => a.label.localeCompare(b.label, 'fa'));
}

/**
 * واکشی کاتالوگ عمومی مبدأهای فعال ارسال از بای‌مانی (I18).
 * در حالت local یا قطعی بای‌مانی، آرایهٔ خالی برمی‌گرداند و صفحه را متوقف نمی‌کند.
 */
export async function getCatalogShippingOrigins({ revalidate = 60 } = {}) {
  try {
    const baseUrl = typeof BYEMONEY_API_URL === 'string' ? BYEMONEY_API_URL.trim() : '';
    if (!baseUrl) return [];

    const fetchOptions = {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
      ...(revalidate > 0 ? { next: { revalidate } } : { cache: 'no-store' }),
    };

    const res = await fetch(`${baseUrl}/api/shipping-origins`, fetchOptions);
    if (!res.ok) return [];

    const data = await res.json();
    if (!Array.isArray(data)) return [];

    return data
      .map((item) => {
        const originId = typeof item?.originId === 'string' ? item.originId.trim() : '';
        const displayName = typeof item?.displayName === 'string' ? item.displayName.trim() : originId;
        const region = item?.region && typeof item.region === 'object' ? item.region : null;
        const regionCode = typeof region?.code === 'string' ? region.code.trim() : '';
        const regionDisplayName = typeof region?.displayName === 'string' ? region.displayName.trim() : regionCode;
        if (!originId) return null;
        return {
          originId,
          displayName: displayName || originId,
          regionCode,
          regionDisplayName: regionDisplayName || regionCode,
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * واکشی فهرست مناطق ارسال برای فیلتر فروشگاه (منبع: کاتالوگ عمومی بای‌مانی)
 */
export async function getShippingRegions() {
  const origins = await getCatalogShippingOrigins({ revalidate: 60 });
  return extractShippingRegions(origins);
}

/**
 * واکشی فهرست مبدأهای ارسال (برای سازگاری با مصرف‌کننده‌های موجود)
 */
export async function getShippingOrigins() {
  return withErrorHandling(
    async () => {
      const response = await apiClient(
        '/api/shipping-origins?fields[0]=originId&fields[1]=displayName&pagination[limit]=100&sort=displayName:asc',
        PRODUCT_CACHE_OPTIONS
      );
      const list = Array.isArray(response?.data) ? response.data : [];
      return list
        .map((item) => {
          const attrs = item?.attributes || item || {};
          const id = typeof attrs.originId === 'string' ? attrs.originId.trim() : '';
          const label = typeof attrs.displayName === 'string' ? attrs.displayName.trim() : id;
          return id ? { id, label: label || id } : null;
        })
        .filter(Boolean);
    },
    'واکشی مبدأهای ارسال',
    []
  );
}

/**
 * واکشی محصولات با صفحه‌بندی (تابع حساس)
 */
export async function getProductsPaginated(
  page = 1,
  pageSize = PRODUCTS_PAGE_SIZE,
  sort = DEFAULT_PRODUCT_SORT,
  { categorySlug, subCategorySlug, subSlugs = [], regionCode, throwOnError = false } = {}
) {
  const fetchPaginated = async () => {
    const params = new URLSearchParams({
      status: 'published',
      ...PRODUCT_CARD_PARAMS,
      'pagination[page]': String(page),
      'pagination[pageSize]': String(pageSize),
    });
    appendStrapiSortParams(params, sort);

    if (subCategorySlug) {
      params.set('filters[categories][slug][$eq]', subCategorySlug);
    }
    else if (categorySlug) {
      const validSubSlugs = Array.isArray(subSlugs) ? subSlugs.filter(Boolean) : [];

      if (validSubSlugs.length === 0) {
        params.set('filters[categories][slug][$eq]', categorySlug);
      } else {
        const allSlugs = [categorySlug, ...validSubSlugs];
        allSlugs.forEach((slug, idx) => {
          params.set(`filters[categories][slug][$in][${idx}]`, slug);
        });
      }
    }

    if (regionCode && typeof regionCode === 'string' && regionCode.trim()) {
      params.set('regionCode', regionCode.trim());
    }

    if (process.env.NODE_ENV === 'development') {
      console.log('🔍 Products Query URL:', decodeURIComponent(params.toString()));
    }

    const res = await apiClient(`/api/products?${params.toString()}`, PRODUCT_CACHE_OPTIONS);

    return {
      data: formatStrapiProducts(res),
      meta: res?.meta || {},
    };
  };

  if (throwOnError) {
    return fetchPaginated();
  }

  return withErrorHandling(
    fetchPaginated,
    'واکشی محصولات صفحه‌بندی‌شده',
    {
      data: [],
      meta: { pagination: { page: 1, pageSize, pageCount: 0, total: 0 } },
    }
  );
}

/**
 * واکشی محصولات مرتبط (هم‌دسته‌بندی، با استثنا کردن محصول جاری)
 * @param {{
 *   currentId?: string | number,
 *   currentSlug?: string,
 *   categorySlug?: string,
 *   limit?: number
 * }} params
 */
export async function getRelatedProducts({ currentId = null, currentSlug = null, categorySlug = null, limit = 6 } = {}) {
  return withErrorHandling(
    async () => {
      const excludeCurrent = (list) =>
        list.filter((p) => {
          if (currentSlug && p.slug === currentSlug) return false;
          if (currentId && String(p.id) === String(currentId)) return false;
          if (currentId && String(p.documentId) === String(currentId)) return false;
          return true;
        });

      let result = [];
      if (categorySlug) {
        const url = `/api/products?status=published&${PRODUCT_CARD_QUERY}&pagination[limit]=${limit + 4}&sort[0]=inStock:desc&sort[1]=displayOrder:asc&sort[2]=createdAt:desc&filters[categories][slug][$eq]=${encodeURIComponent(categorySlug)}`;
        const res = await apiClient(url, PRODUCT_CACHE_OPTIONS);
        result = excludeCurrent(formatStrapiProducts(res));
      }

      if (result.length < limit) {
        const fbUrl = `/api/products?status=published&${PRODUCT_CARD_QUERY}&pagination[limit]=${limit + 4}&sort[0]=inStock:desc&sort[1]=displayOrder:asc&sort[2]=createdAt:desc`;
        const fbRes = await apiClient(fbUrl, PRODUCT_CACHE_OPTIONS);
        const extra = excludeCurrent(formatStrapiProducts(fbRes)).filter(
          (p) => !result.some((r) => String(r.id) === String(p.id))
        );
        result = [...result, ...extra];
      }

      return result.slice(0, limit);
    },
    'واکشی محصولات مرتبط',
    []
  );
}