/**
 * ProductDetails — Server Component (Hero Section)
 *
 * @param {{
 *   product: object,
 *   breadcrumbItems: Array,
 *   categoryLink?: { name: string, href: string } | null,
 *   commentsCount?: number
 * }} props
 */

import Link from 'next/link';
import { MessageSquare, Truck, ShieldCheck, Headphones } from 'lucide-react';
import Breadcrumb from '@/components/ui/BreadCrumb/Breadcrumb';
import ProductGallery from '@/components/products/ProductGallery/ProductGallery';
import ProductSpecs from '@/modules/products/ProductSpecs/ProductSpecs';
import { formatPrice } from '@/lib/formatters';
import ProductPurchaseBox from './ProductPurchaseBox';
import ProductShareButton from './ProductShareButton';
import ProductCommentsLink from './ProductCommentsLink';
import styles from './ProductDetails.module.scss';

export default function ProductDetails({
  product,
  breadcrumbItems,
  categoryLink = null,
  commentsCount = 0,
}) {
  const { specifications = [] } = product;

  const fallbackCategory = product.categories?.[0];
  const resolvedCategoryName = categoryLink?.name || fallbackCategory?.name || null;
  const resolvedCategoryHref = categoryLink?.href || null;

  return (
    <section className={styles.productHero} aria-label="مشخصات و خرید محصول">
      <div className="container">
        <Breadcrumb items={breadcrumbItems} />

        <div className={styles.layoutGrid}>
          {/* ستون گالری تصاویر */}
          <div className={styles.galleryCol}>
            <ProductGallery images={product.images} productTitle={product.title} />
          </div>

          {/* ستون اطلاعات و خرید */}
          <div className={styles.infoCol}>
            <div className={styles.metaBar}>
              <div className={styles.metaStart}>
                {resolvedCategoryName &&
                  (resolvedCategoryHref ? (
                    <Link href={resolvedCategoryHref} className={styles.categoryBadge}>
                      {resolvedCategoryName}
                    </Link>
                  ) : (
                    <span className={styles.categoryBadge}>{resolvedCategoryName}</span>
                  ))}

                <ProductCommentsLink
                  targetId="comments"
                  fallbackId="product-comments"
                  className={styles.commentsLink}
                >
                  <MessageSquare size={14} aria-hidden="true" />
                  <span>
                    {commentsCount > 0 ? `${formatPrice(commentsCount)} دیدگاه` : 'ثبت دیدگاه'}
                  </span>
                </ProductCommentsLink>
              </div>

              <ProductShareButton title={product.title} />
            </div>

            <h1 className={styles.title}>{product.title}</h1>

            {product.shortDescription && (
              <p className={styles.shortDescription}>{product.shortDescription}</p>
            )}

            <ProductPurchaseBox product={product} />

            <ul className={styles.trustStrip} aria-label="مزایای خرید">
              <li className={styles.trustItem}>
                <Truck size={16} aria-hidden="true" />
                <span>
                  {product.shippingOrigin?.label
                    ? `ارسال از ${product.shippingOrigin.label} به سراسر کشور`
                    : 'ارسال به سراسر کشور'}
                </span>
              </li>
              <li className={styles.trustItem}>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>تضمین اصالت و سلامت کالا</span>
              </li>
              <li className={styles.trustItem}>
                <Headphones size={16} aria-hidden="true" />
                <span>پشتیبانی و پیگیری سفارش</span>
              </li>
            </ul>
          </div>
        </div>

        <ProductSpecs specifications={specifications} />
      </div>
    </section>
  );
}
