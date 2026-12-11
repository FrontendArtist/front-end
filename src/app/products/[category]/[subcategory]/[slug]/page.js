/**
 * Product Single Page — Deep Nested Route
 * Path: /products/[category]/[subcategory]/[slug]
 */

import { notFound, permanentRedirect } from 'next/navigation';
import { getProductBySlug } from '@/lib/productsApi';
import {
  buildProductMetadata,
  resolveCanonicalProductPath,
  safeDecodeSegment,
} from '@/lib/productPageHelpers';
import ProductSinglePage from '@/modules/products/ProductSinglePage/ProductSinglePage';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  return buildProductMetadata(product);
}

export default async function ProductPage({ params }) {
  const { category, subcategory, slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const canonical = resolveCanonicalProductPath(product);
  const decodedCategory = safeDecodeSegment(category);
  const decodedSubcategory = safeDecodeSegment(subcategory);

  if (
    !canonical.subcategorySlug ||
    canonical.categorySlug !== decodedCategory ||
    canonical.subcategorySlug !== decodedSubcategory
  ) {
    permanentRedirect(encodeURI(canonical.path));
  }

  return <ProductSinglePage product={product} />;
}
