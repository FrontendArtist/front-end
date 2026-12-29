import { getDiscountedCoursePrice } from './coursePricing';
import { formatSingleImage } from './strapiUtils';
import { pickShippingOrigin } from './shippingOrigin';
import { normalizeCoverCrop } from './coverCrop';

function formatProductVariants(rawVariants, attrs, parentIsAvailable, discountUntil) {
  if (!Array.isArray(rawVariants) || rawVariants.length === 0) return [];
  return rawVariants
    .filter((v) => v && typeof v === 'object' && (v.title || v.integrationId))
    .map((v) => {
      const origPrice = Number(v.price) || 0;
      const finalPrice = getDiscountedCoursePrice({ ...attrs, price: origPrice });
      const variantDiscountPercent = finalPrice < origPrice ? Number(attrs.discountPercent) : 0;
      const variantStock = typeof v.stock === 'number'
        ? v.stock
        : (v.stock != null && Number.isFinite(Number(v.stock)) ? Number(v.stock) : 0);
      const variantAvailable = parentIsAvailable && v.isAvailable !== false;
      const integrationId = typeof v.integrationId === 'string' && v.integrationId.trim()
        ? v.integrationId.trim().toLowerCase()
        : null;

      return {
        id: integrationId || String(v.id || ''),
        integrationId,
        title: v.title || '',
        sku: v.sku || null,
        price: { noor: finalPrice, toman: finalPrice, original: origPrice },
        priceNoor: finalPrice,
        originalPrice: origPrice,
        originalPriceNoor: origPrice,
        discountPercent: variantDiscountPercent,
        discountPrice: variantDiscountPercent > 0 ? finalPrice : null,
        discountUntil,
        stock: variantStock,
        isAvailable: variantAvailable,
        isDefault: Boolean(v.isDefault),
        weight: v.weight != null && Number.isFinite(Number(v.weight)) ? Number(v.weight) : null,
      };
    });
}

/**
 * Formats your specific Strapi API response for PRODUCTS.
 */
export function formatStrapiProducts(apiResponse) {
  if (!apiResponse || !apiResponse.data) return [];

  const rawList = Array.isArray(apiResponse.data)
    ? apiResponse.data
    : [apiResponse.data];

  return rawList
    .filter(item => item && (item.title || item.attributes?.title))
    .map(item => {
      const attrs = item.attributes || item;
      const rawPrice = attrs.priceNoor ?? (typeof attrs.price === 'object' ? (attrs.price?.noor ?? attrs.price?.toman) : attrs.price) ?? 0;
      const priceVal = Number(rawPrice) || 0;

      const shortDescription =
        attrs.shortDescription ||
        (attrs.description && attrs.description[0]?.children?.[0]?.text) ||
        attrs.excerpt ||
        '';

      const description = attrs.description ?? null;
      const specifications = Array.isArray(attrs.specifications) ? attrs.specifications : [];
      const baseStock = typeof attrs.stock === 'number' ? attrs.stock : 0;
      const baseIsAvailable = attrs.isAvailable !== false;

      const rawImages =
        attrs.images?.data ||
        attrs.images ||
        attrs.image?.data ||
        attrs.image ||
        attrs.cover?.data ||
        attrs.cover ||
        attrs.media?.data ||
        attrs.media ||
        null;
      const imagesList = Array.isArray(rawImages) ? rawImages : (rawImages ? [rawImages] : []);
      const images = imagesList.map(img => formatSingleImage(img));
      const coverImageId = imagesList[0]?.id ?? null;
      const coverCrop = normalizeCoverCrop(attrs.coverCrop);
      const mainImage = images.length > 0
        ? images[0]
        : formatSingleImage(attrs.image || attrs.cover || attrs.images || null);

      const rawCats = attrs.categories?.data || attrs.categories || [];
      const catList = Array.isArray(rawCats) ? rawCats : (rawCats ? [rawCats] : []);
      const categories = catList.map(cat => {
        const categoryData = cat?.data ? cat.data : cat;
        const categoryAttrs = categoryData?.attributes || categoryData || {};

        let parentData = null;
        if (categoryAttrs.parent && categoryAttrs.parent.slug) {
          const pAttrs = categoryAttrs.parent.attributes || categoryAttrs.parent;
          parentData = { slug: pAttrs.slug, name: pAttrs.name };
        } else if (categoryAttrs.parent?.data) {
          const parentContent = categoryAttrs.parent.data;
          const parentAttrs = parentContent?.attributes || parentContent;
          parentData = { slug: parentAttrs.slug, name: parentAttrs.name };
        }

        return {
          slug: categoryAttrs.slug,
          name: categoryAttrs.name,
          parent: parentData
        };
      }).filter(c => c.slug || c.name);

      const discountUntil = attrs.discountUntil || null;
      const rawVariants = attrs.variants?.data || attrs.variants || [];
      const formattedVariants = attrs.hasVariants === true
        ? formatProductVariants(rawVariants, attrs, baseIsAvailable, discountUntil)
        : [];
      const hasVariants = Boolean(attrs.hasVariants === true && formattedVariants.length > 0);
      const variantOptionLabel = hasVariants
        ? ((typeof attrs.variantOptionLabel === 'string' && attrs.variantOptionLabel.trim()) || 'انتخاب گزینه')
        : '';

      let originalPrice = priceVal;
      let finalPrice = getDiscountedCoursePrice({ ...attrs, price: originalPrice });
      let discountPercent = finalPrice < originalPrice ? Number(attrs.discountPercent) : 0;
      let discountPrice = discountPercent > 0 ? finalPrice : null;
      let stock = baseStock;
      let isAvailable = baseIsAvailable;
      let maxPriceNoor = finalPrice;

      if (hasVariants) {
        const sellable = formattedVariants.filter((v) => v.isAvailable && v.stock > 0);
        const pool = sellable.length > 0 ? sellable : formattedVariants;
        const minVariant = pool.reduce(
          (min, v) => (v.priceNoor < min.priceNoor ? v : min),
          pool[0],
        );
        originalPrice = minVariant.originalPrice;
        finalPrice = minVariant.priceNoor;
        discountPercent = minVariant.discountPercent;
        discountPrice = minVariant.discountPrice;
        maxPriceNoor = Math.max(...formattedVariants.map((v) => v.priceNoor));
        stock = formattedVariants.reduce(
          (sum, v) => sum + (v.isAvailable && v.stock > 0 ? v.stock : 0),
          0,
        );
        isAvailable = baseIsAvailable && formattedVariants.some((v) => v.isAvailable && v.stock > 0);
      }

      const priceObject = { noor: finalPrice, toman: finalPrice, original: originalPrice };

      return {
        id: item.id,
        documentId: item.documentId || String(item.id || ''),
        title: attrs.title || '',
        slug: attrs.slug || '',
        price: priceObject,
        priceNoor: finalPrice,
        maxPriceNoor: maxPriceNoor,
        originalPrice: originalPrice,
        originalPriceNoor: originalPrice,
        discountPercent: discountPercent,
        discountPrice: discountPrice,
        discountUntil: discountUntil,
        shortDescription: shortDescription,
        description: description,
        specifications: specifications,
        stock: stock,
        isAvailable: isAvailable,
        hasVariants: hasVariants,
        variantOptionLabel: variantOptionLabel,
        variants: formattedVariants,
        images: images,
        image: mainImage,
        coverImageId: coverImageId,
        coverCrop: coverCrop,
        categories: categories,
        shippingOrigin: pickShippingOrigin(attrs.shippingOrigin),
      };
    });
}

/**
 * @private فرمت خلاصه محصول برای embed در داده‌های categories
 */
export function formatStrapiProduct(product) {
  const attr = product.attributes || product || {};
  const img = attr.images?.data?.[0]
    ? formatSingleImage(attr.images.data[0])
    : { url: '/images/placeholder.png' };

  const discountUntil = attr.discountUntil || null;
  const originalPrice = Number(attr.priceNoor ?? (typeof attr.price === 'object' ? (attr.price?.noor ?? attr.price?.toman) : attr.price)) || 0;
  const finalPrice = getDiscountedCoursePrice({ ...attr, price: originalPrice });
  const discountPercent = finalPrice < originalPrice ? Number(attr.discountPercent) : 0;
  const discountPrice = discountPercent > 0 ? finalPrice : null;

  return {
    id: product.id,
    documentId: product.documentId || attr.documentId || String(product.id || ''),
    title: attr.title,
    slug: attr.slug,
    price: { noor: finalPrice, toman: finalPrice, original: originalPrice },
    priceNoor: finalPrice,
    originalPriceNoor: originalPrice,
    originalPrice,
    discountPercent,
    discountPrice,
    discountUntil,
    image: img.url,
    shippingOrigin: pickShippingOrigin(attr.shippingOrigin),
  };
}
