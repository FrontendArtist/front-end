import Accordion from '@/components/ui/Accordion/Accordion';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import styles from './FaqSection.module.scss';

const FaqSection = ({ data = [], serverError = false }) => {
  const faqs = data;

  return (
    <section className={`${styles.faqSection} section`}>
      <div className="container">
        <header className={styles.header}>
          <h2 className={styles.title}>سوالات متداول</h2>
        </header>
        {serverError ? (
          <StatusMessage
            variant="error"
            icon="wifi-off"
            size="sm"
            title="ارتباط با سرور برقرار نشد"
            description="دریافت سوالات متداول با اختلال موقت مواجه شد."
            showRetry
          />
        ) : faqs && faqs.length > 0 ? (
          <div className={styles.accordionWrapper}>
            <Accordion items={faqs} />
          </div>
        ) : (
          <StatusMessage
            variant="empty"
            icon="faq"
            size="sm"
            title="هیچ سوال متداولی موجود نیست"
            description="پاسخ پرسش‌های رایج به‌زودی در این بخش اضافه می‌شود."
          />
        )}
      </div>
    </section>
  );
};

export default FaqSection;

