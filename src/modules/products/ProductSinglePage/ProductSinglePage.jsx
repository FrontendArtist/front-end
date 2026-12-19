import { getRelatedProducts } from '@/lib/productsApi';
import { getComments } from '@/lib/commentsApi';
import { parseRichTextToHtml } from '@/lib/htmlUtils';
import {
  resolveCanonicalProductPath,
  getProductPrimaryCategoryLink,
  buildProductBreadcrumbItems,
  buildProductJsonLd,
  serializeJsonLd,
} from '@/lib/productPageHelpers';
import ProductDetails from '@/modules/products/ProductDetails/ProductDetails';
import ProductDescription from '@/modules/products/ProductDescription/ProductDescription';
import RelatedProducts from '@/modules/products/RelatedProducts/RelatedProducts';
import CommentsSection from '@/modules/comments/CommentsSection';
import ProductViewTracker from './ProductViewTracker';
import styles from './ProductSinglePage.module.scss';

/**
 * ProductSinglePage — Unified Server Component for all product detail routes.
 *
 * @param {{ product: object }} props
 */
export default async function ProductSinglePage({ product }) {
  const canonical = resolveCanonicalProductPath(product);
  const categoryLink = getProductPrimaryCategoryLink(product);
  const breadcrumbItems = buildProductBreadcrumbItems(product);
  const jsonLd = buildProductJsonLd(product);

  const relatedCategorySlug = canonical.subcategorySlug || canonical.categorySlug;

  const [initialComments, relatedProducts, parsedDescription] = await Promise.all([
    getComments('product', product.documentId),
    getRelatedProducts({
      currentId: product.id,
      currentSlug: product.slug,
      categorySlug: relatedCategorySlug,
      limit: 6,
    }),
    parseRichTextToHtml(product.description),
  ]);

  return (
    <main className={styles.productPageMain}>
      <ProductViewTracker documentId={product.documentId} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />

      <ProductDetails
        product={product}
        breadcrumbItems={breadcrumbItems}
        categoryLink={categoryLink}
        commentsCount={initialComments.length}
      />

      {parsedDescription && (
        <div className={`container ${styles.sectionBlock}`}>
          <ProductDescription html={parsedDescription} />
        </div>
      )}

      {relatedProducts.length > 0 && (
        <div className={`container ${styles.sectionBlock}`}>
          <RelatedProducts products={relatedProducts} />
        </div>
      )}

      <div id="product-comments" className={`container ${styles.commentsSection}`}>
        <CommentsSection
          entityType="product"
          entityId={product.documentId}
          initialComments={initialComments}
        />
      </div>
    </main>
  );
}
