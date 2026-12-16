'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
import { Swiper, SwiperSlide } from 'swiper/react';
import { Autoplay, EffectFade, Keyboard, A11y } from 'swiper/modules';
import { ChevronLeft, ChevronRight, ArrowLeft, Sparkles } from 'lucide-react';

import 'swiper/css';
import 'swiper/css/effect-fade';

import { HERO_SLIDES } from './heroSlides';
import styles from './HeroSliderSection.module.scss';

const HeroSliderSection = () => {
  const [activeIndex, setActiveIndex] = useState(0);
  const swiperRef = useRef(null);

  const handleSlideTo = (index) => {
    swiperRef.current?.slideToLoop(index);
  };

  return (
    <section className={styles.heroSliderSection} aria-label="اسلایدر اصلی طرح الهی">
      <Swiper
        dir="rtl"
        modules={[Autoplay, EffectFade, Keyboard, A11y]}
        effect="fade"
        fadeEffect={{ crossFade: true }}
        speed={900}
        loop={true}
        autoplay={{
          delay: 6000,
          disableOnInteraction: false,
          pauseOnMouseEnter: true,
        }}
        keyboard={{ enabled: true }}
        onSwiper={(swiper) => {
          swiperRef.current = swiper;
        }}
        onSlideChange={(swiper) => {
          setActiveIndex(swiper.realIndex);
        }}
        className={styles.swiper}
      >
        {HERO_SLIDES.map((slide, index) => {
          const HeadingTag = index === 0 ? 'h1' : 'h2';

          return (
            <SwiperSlide key={slide.id} className={styles.slide}>
              <picture className={styles.picture}>
                <source media="(max-width: 768px)" srcSet={slide.mobileImage} />
                <img
                  src={slide.desktopImage}
                  alt={slide.alt}
                  className={styles.slideImage}
                  fetchPriority={index === 0 ? 'high' : 'auto'}
                  loading={index === 0 ? 'eager' : 'lazy'}
                  style={{
                    '--pos-desktop': slide.desktopPosition,
                    '--pos-mobile': slide.mobilePosition,
                  }}
                />
              </picture>

              <Link
                href={slide.href}
                className={styles.slideBackdropLink}
                aria-label={slide.title}
                tabIndex={-1}
              />

              <div className={styles.topVignette} aria-hidden="true" />
              <div className={styles.contentScrim} aria-hidden="true" />
              <div className={styles.bottomFade} aria-hidden="true" />

              <div className={styles.contentContainer}>
                <div className={styles.contentBox}>
                  <span className={styles.badge}>
                    <Sparkles size={14} aria-hidden="true" />
                    <span>{slide.tag}</span>
                  </span>

                  <HeadingTag className={styles.title}>{slide.title}</HeadingTag>

                  <p className={styles.subtitle}>{slide.subtitle}</p>

                  <Link href={slide.href} className={styles.ctaButton}>
                    <span>{slide.ctaText}</span>
                    <ArrowLeft size={18} className={styles.ctaIcon} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </SwiperSlide>
          );
        })}
      </Swiper>

      <div className={styles.controlsOverlay}>
        <nav className={styles.tabsNav} aria-label="انتخاب اسلاید">
          {HERO_SLIDES.map((slide, index) => {
            const isActive = activeIndex === index;
            const slideNumber = `0${index + 1}`;

            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => handleSlideTo(index)}
                className={`${styles.tabButton} ${isActive ? styles.tabActive : ''}`}
                aria-current={isActive ? 'true' : undefined}
              >
                <span className={styles.tabHeader}>
                  <span className={styles.tabNumber}>{slideNumber}</span>
                  <span className={styles.tabLabel}>{slide.tabLabel}</span>
                </span>
                <span className={styles.tabTrack} aria-hidden="true">
                  {isActive && (
                    <span key={activeIndex} className={styles.tabProgress} />
                  )}
                </span>
              </button>
            );
          })}
        </nav>

        <div className={styles.mobileDots} aria-label="نشانگر اسلایدها">
          {HERO_SLIDES.map((slide, index) => {
            const isActive = activeIndex === index;

            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => handleSlideTo(index)}
                className={`${styles.dotButton} ${isActive ? styles.dotActive : ''}`}
                aria-label={`رفتن به اسلاید ${slide.tabLabel}`}
                aria-current={isActive ? 'true' : undefined}
              >
                {isActive && (
                  <span key={activeIndex} className={styles.dotProgress} />
                )}
              </button>
            );
          })}
        </div>

        <div className={styles.navButtons}>
          <button
            type="button"
            onClick={() => swiperRef.current?.slidePrev()}
            className={styles.navButton}
            aria-label="اسلاید قبلی"
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => swiperRef.current?.slideNext()}
            className={styles.navButton}
            aria-label="اسلاید بعدی"
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
};

export default HeroSliderSection;
