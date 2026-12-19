'use client';
import Link from 'next/link';
import ArticleCard from '@/components/cards/ArticleCard/ArticleCard';
import BaseSlider from '@/components/layout/BaseSlider/BaseSlider';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import styles from './ArticlesSection.module.scss';

const ArticlesSection = ({ data = [], serverError = false }) => {
  const renderArticleCard = (article) => <ArticleCard article={article} />;

  // Show fallback message if server error
  if (serverError) {
    return (
      <section className={`${styles.articlesSection} section`}>
        <div className="container">
          <header className={styles.header}>
            <h2 className={styles.title}>آخرین مقالات</h2>
            <Link href="/articles" className={styles.viewAllLink}>
              مشاهده همه ...
            </Link>
          </header>
          <StatusMessage
            variant="error"
            icon="wifi-off"
            size="sm"
            title="ارتباط با سرور برقرار نشد"
            description="دریافت مقالات با اختلال موقت مواجه شد."
            showRetry
          />
        </div>
      </section>
    );
  }

  if (!data || data.length === 0) {
    return (
      <section className={`${styles.articlesSection} section`}>
        <div className="container">
          <header className={styles.header}>
            <h2 className={styles.title}>آخرین مقالات</h2>
            <Link href="/articles" className={styles.viewAllLink}>
              مشاهده همه ...
            </Link>
          </header>
          <StatusMessage
            variant="empty"
            icon="articles"
            size="sm"
            title="در حال حاضر مقاله‌ای وجود ندارد"
            description="مقالات جدید به‌زودی در این بخش منتشر می‌شوند."
          />
        </div>
      </section>
    );
  }

  return (
    <section className={`${styles.articlesSection} section`}>
      <div className="container">
        <header className={styles.header}>
          <h2 className={styles.title}>آخرین مقالات</h2>
          <Link href="/articles" className={styles.viewAllLink}>
            مشاهده همه ...
          </Link>
        </header>
        <div className={styles.sliderWrapper}>
          <BaseSlider
            items={data}
            renderItem={renderArticleCard}
            slidesPerView={3}
            loop={true}
            breakpoints={{
              320: { slidesPerView: 1, spaceBetween: 15 },
              576: { slidesPerView: 2, spaceBetween: 15 },
              768: { slidesPerView: 3, spaceBetween: 20 },

            }}
          />
        </div>
      </div>
    </section>
  );
};

export default ArticlesSection;

