'use client';
import Link from 'next/link';
import ProductCard from '@/components/cards/ProductCard/ProductCard';
import BaseSlider from '@/components/layout/BaseSlider/BaseSlider';
import NoorRateBadge from '@/components/ui/NoorRateBadge/NoorRateBadge';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import styles from './ProductsSection.module.scss';

const ProductsSection = ({ data = [], serverError = false }) => {
  const products = data;

  /**
   * Function to render a single product card for the slider.
   * @param {object} product - The product data object.
   * @returns {React.ReactNode} The ProductCard component.
   */
  const renderProductCard = (product) => {
    return <ProductCard product={product} />;
  };

  // Show fallback message if server error
  if (serverError) {
    return (
      <section id="products-section" className={`${styles.productsSection} section`}>
        <div className="container">
          <header className={styles.header}>
            <h2 className={styles.title}>محصولات پیشنهادی</h2>
            <Link href="/products" className={styles.viewAllLink}>
              مشاهده همه ...
            </Link>
          </header>
          <StatusMessage
            variant="error"
            icon="wifi-off"
            size="sm"
            title="ارتباط با سرور برقرار نشد"
            description="دریافت فهرست محصولات با اختلال موقت مواجه شد."
            showRetry
          />
        </div>
      </section>
    );
  }

  if (!products || products.length === 0) {
    return (
      <section id="products-section" className={`${styles.productsSection} section`}>
        <div className="container">
          <header className={styles.header}>
            <h2 className={styles.title}>محصولات پیشنهادی</h2>
            <Link href="/products" className={styles.viewAllLink}>
              مشاهده همه ...
            </Link>
          </header>
          <StatusMessage
            variant="empty"
            icon="products"
            size="sm"
            title="در حال حاضر محصولی وجود ندارد"
            description="محصولات جدید به‌زودی در این بخش قرار می‌گیرند."
          />
        </div>
      </section>
    );
  }

  return (
    <section id="products-section" className={`${styles.productsSection} section`}>
      <div className="container">
        <header className={styles.header}>
          <div className={styles.titleGroup}>
            <h2 className={styles.title}>محصولات پیشنهادی</h2>
            <NoorRateBadge align="start" />
          </div>
          <Link href="/products" className={styles.viewAllLink}>
            مشاهده همه ...
          </Link>
        </header>
        <div className={styles.sliderWrapper}>
          <BaseSlider
            items={products}
            renderItem={renderProductCard}
            loop={true}
            breakpoints={{
              320: { slidesPerView: 1, spaceBetween: 15 },
              440: { slidesPerView: 2, spaceBetween: 15 },
              576: { slidesPerView: 2, spaceBetween: 15 },
              768: { slidesPerView: 3, spaceBetween: 20 },
              1024: { slidesPerView: 3, spaceBetween: 20 },
              1440: { slidesPerView: 4, spaceBetween: 20 },
            }}
          />
        </div>
      </div>
    </section>
  );
};

export default ProductsSection; 