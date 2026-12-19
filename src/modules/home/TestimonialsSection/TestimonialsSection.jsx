import TestimonialsSlider from './TestimonialsSlider';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import styles from './TestimonialsSection.module.scss';

const TestimonialsSection = ({ data = [], serverError = false }) => {
  const testimonials = data;

  return (
    <section className={`${styles.testimonialsSection} section`}>
      <div className={`${styles.container} container`}>
        <header className={styles.header}>
          <h2 className={styles.title}>نظرات</h2>
        </header>
        {serverError ? (
          <StatusMessage
            variant="error"
            icon="wifi-off"
            size="sm"
            title="ارتباط با سرور برقرار نشد"
            description="دریافت نظرات کاربران با اختلال موقت مواجه شد."
            showRetry
          />
        ) : testimonials && testimonials.length > 0 ? (
          <TestimonialsSlider testimonials={testimonials} />
        ) : (
          <StatusMessage
            variant="empty"
            icon="comments"
            size="sm"
            title="هیچ نظری موجود نیست"
            description="دیدگاه‌های همراهان به‌زودی در این بخش نمایش داده می‌شوند."
          />
        )}
      </div>
    </section>
  );
};

export default TestimonialsSection;
