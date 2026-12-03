/**
 * Product Single Page - Dynamic Route
 * 
 * Data fetched via API Layer abstraction (productsApi.js)
 * Implements Server-Side Rendering (SSR) for optimal SEO
 */

import { notFound, permanentRedirect } from 'next/navigation';
import ProductDetails from '@/modules/products/ProductDetails/ProductDetails';
import ArticleReader from '@/app/articles/[slug]/ArticleReader';
import { getProductBySlug, getProductCategoryPath } from '@/lib/productsApi';
import { getComments } from '@/lib/commentsApi';
import { parseRichTextToHtml } from '@/lib/htmlUtils';
import CommentsSection from '@/modules/comments/CommentsSection';
import productPageStyles from '@/app/products/[category]/[subcategory]/[slug]/page.module.scss';

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) {
    return { title: 'محصول یافت نشد' };
  }

  return {
    title: product.title,
    description: product.shortDescription,
  };
}

/**
 * Legacy Product Page - Permanent Redirect Handler
 * 
 * Responsibilities:
 * - Fetch product to ensure slug validity
 * - Resolve canonical nested path
 * - Issue 301 redirect to new URL
 */
export default async function ProductPage({ params }) {
  const { slug } = await params;

  const product = await getProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const pathInfo = await getProductCategoryPath(slug);
  if (pathInfo?.categorySlug) {
    const target = `/products/${pathInfo.categorySlug}${pathInfo.subcategorySlug ? `/${pathInfo.subcategorySlug}` : ''
      }/${slug}`;

    permanentRedirect(target);
  }

  const breadcrumbItems = [
    { label: 'خانه', href: '/' },
    { label: 'محصولات', href: '/products' },
    { label: product.title, active: true },
  ];

  // Fetch comments and parse description in parallel
  const [initialComments, parsedDescription] = await Promise.all([
    getComments('product', product.documentId),
    parseRichTextToHtml(product.description),
  ]);

  return (
    <>
      <ProductDetails product={product} breadcrumbItems={breadcrumbItems} />

      {parsedDescription && (
        <div className={`container ${productPageStyles.contentSection}`}>
          <ArticleReader content={parsedDescription} />
        </div>
      )}

      {/* Comments Section */}
      <div className={`container ${productPageStyles.commentsSection}`}>
        <CommentsSection
          entityType="product"
          entityId={product.documentId}
          initialComments={initialComments}
        />
      </div>
    </>
  );
}



