/**
 * Product Single Page - Fallback & Canonical Redirect Route
 * Path: /product/[slug]
 */

import { notFound, permanentRedirect } from 'next/navigation';
import { getProductBySlug } from '@/lib/productsApi';
import {
  buildProductMetadata,
  resolveCanonicalProductPath,
} from '@/lib/productPageHelpers';
import ProductSinglePage from '@/modules/products/ProductSinglePage/ProductSinglePage';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  return buildProductMetadata(product);
}

export default async function ProductPage({ params }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const canonical = resolveCanonicalProductPath(product);
  if (canonical.categorySlug) {
    permanentRedirect(encodeURI(canonical.path));
  }

  return <ProductSinglePage product={product} />;
}
