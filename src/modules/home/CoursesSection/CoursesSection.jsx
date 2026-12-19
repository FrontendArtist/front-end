'use client';
import Link from 'next/link';
import CourseCard from '@/components/cards/CourseCard/CourseCard';
import BaseSlider from '@/components/layout/BaseSlider/BaseSlider';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import styles from './CoursesSection.module.scss';

/**
 * CoursesSection - بخش نمایش آخرین دوره‌ها در صفحه اصلی
 * 
 * این کامپوننت Client Component است که داده را از طریق props دریافت می‌کند.
 * داده‌ها در app/page.js (Server Component) با استفاده از getCourses() از Strapi واکشی می‌شوند.
 * 
 * معماری:
 * Server Component (page.js) → SSR Fetch → Client Component (CoursesSection) → Interactive Slider
 * 
 * @param {object} props - Props کامپوننت
 * @param {Array} props.data - آرایه دوره‌های دریافتی از Strapi
 * @returns {React.ReactElement} بخش نمایش دوره‌ها
 */
const CoursesSection = ({ data = [], serverError = false }) => {
  /**
   * Function to render a single course card for the slider.
   * @param {object} course - The course data object.
   * @returns {React.ReactNode} The CourseCard component.
   */
  const renderCourseCard = (course) => {
    return <CourseCard course={course} />;
  };

  // Fallback در صورت خطای سرور
  if (serverError) {
    return (
      <section id="courses-section" className={`${styles.coursesSection} section`}>
        <div className="container">
          <header className={styles.header}>
            <h2 className={styles.title}>آخرین دوره‌ها</h2>
            <Link href="/courses" className={styles.viewAllLink}>
              مشاهده همه
            </Link>
          </header>
          <StatusMessage
            variant="error"
            icon="wifi-off"
            size="sm"
            title="ارتباط با سرور برقرار نشد"
            description="دریافت فهرست دوره‌ها با اختلال موقت مواجه شد."
            showRetry
          />
        </div>
      </section>
    );
  }

  if (!data || data.length === 0) {
    return (
      <section id="courses-section" className={`${styles.coursesSection} section`}>
        <div className="container">
          <header className={styles.header}>
            <h2 className={styles.title}>آخرین دوره‌ها</h2>
            <Link href="/courses" className={styles.viewAllLink}>
              مشاهده همه
            </Link>
          </header>
          <StatusMessage
            variant="empty"
            icon="courses"
            size="sm"
            title="در حال حاضر دوره‌ای در دسترس نیست"
            description="دوره‌های آموزشی جدید به‌زودی در این بخش منتشر می‌شوند."
          />
        </div>
      </section>
    );
  }
  const coursesBreakpoints = {
    0: { slidesPerView: 1, spaceBetween: 15 },
    576: { slidesPerView: 2, spaceBetween: 15 },
    768: { slidesPerView: 2, spaceBetween: 20 },
    1024: { slidesPerView: 2, spaceBetween: 30 },
    1280: { slidesPerView: 2, spaceBetween: 30 },
  };
  return (
    <section id="courses-section" className={`${styles.coursesSection} section`}>
      <div className="container">
        <header className={styles.header}>
          <h2 className={styles.title}>آخرین دوره‌ها</h2>
          <Link href="/courses" className={styles.viewAllLink}>
            مشاهده همه
          </Link>
        </header>
        <div className={styles.sliderWrapper}>
          <BaseSlider
            items={data}
            renderItem={renderCourseCard}
            slidesPerView={1}
            loop={true}
            breakpoints={coursesBreakpoints}
          />

        </div>
      </div>
    </section>
  );
};

export default CoursesSection; 