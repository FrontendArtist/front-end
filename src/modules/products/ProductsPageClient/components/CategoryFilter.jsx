'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import styles from './CategoryFilter.module.scss';
import BaseSlider from '@/components/layout/BaseSlider/BaseSlider';


const FALLBACK_IMAGE = '/images/placeholder.png';

const CATEGORY_SLIDER_BREAKPOINTS = {
  0: { slidesPerView: 2, spaceBetween: 10 },
  480: { slidesPerView: 3, spaceBetween: 12 },
  640: { slidesPerView: 4, spaceBetween: 16 },
  1024: { slidesPerView: 5, spaceBetween: 20 },
  1280: { slidesPerView: 6, spaceBetween: 24 },
};

export default function CategoryFilter({
  categories = [],
  activeCategory = '',
  activeSubCategory = '',
  onSelectCategory,
  onSelectSubCategory,
  getCategoryHref,
  getSubCategoryHref
}) {
  const normalizedCategories = Array.isArray(categories) ? categories : [];
  const selectedCategory = normalizedCategories.find(cat => cat.slug === activeCategory);
  const subCategories = Array.isArray(selectedCategory?.subCategories)
    ? selectedCategory.subCategories
    : [];

  const subTrackRef = useRef(null);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = subTrackRef.current;
    if (!el) {
      setCanScrollRight(false);
      setCanScrollLeft(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 2) {
      setCanScrollRight(false);
      setCanScrollLeft(false);
      return;
    }
    const absScroll = Math.abs(el.scrollLeft);
    setCanScrollRight(absScroll > 2);
    setCanScrollLeft(absScroll < maxScroll - 2);
  }, []);

  useEffect(() => {
    if (!selectedCategory || subCategories.length === 0) {
      setCanScrollRight(false);
      setCanScrollLeft(false);
      return;
    }

    const el = subTrackRef.current;
    if (!el) return;

    updateScrollButtons();

    const handleScroll = () => updateScrollButtons();
    el.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', updateScrollButtons);

    let resizeObserver;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateScrollButtons);
      resizeObserver.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', updateScrollButtons);
      resizeObserver?.disconnect();
    };
  }, [selectedCategory, subCategories.length, updateScrollButtons]);

  useEffect(() => {
    const el = subTrackRef.current;
    if (!el || !selectedCategory || subCategories.length === 0) return;

    const activeEl = el.querySelector('[aria-current="page"]');
    if (!activeEl) return;

    const containerRect = el.getBoundingClientRect();
    const itemRect = activeEl.getBoundingClientRect();
    if (itemRect.left < containerRect.left) {
      el.scrollBy({ left: itemRect.left - containerRect.left - 16, behavior: 'smooth' });
    } else if (itemRect.right > containerRect.right) {
      el.scrollBy({ left: itemRect.right - containerRect.right + 16, behavior: 'smooth' });
    }
  }, [activeSubCategory, selectedCategory, subCategories.length]);

  const handleScrollTrack = (direction) => {
    const el = subTrackRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === 'left' ? -220 : 220,
      behavior: 'smooth',
    });
  };

  const resolveImage = category => {
    const source = category?.image || category?.icon || category?.thumbnail;
    let url = FALLBACK_IMAGE;
    let alt = category?.name || category?.title || 'دسته‌بندی';

    if (typeof source === 'string' && source.trim()) {
      url = source;
    } else if (source && typeof source === 'object') {
      url = source.url || source.src || source.data?.attributes?.url || FALLBACK_IMAGE;
      alt = source.alt || source.alternativeText || alt;
    }

    return {
      url: url || FALLBACK_IMAGE,
      alt,
      unoptimized: Boolean(url?.includes?.('picsum.photos'))
    };
  };

  const handleSelectCategory = slug => {
    onSelectCategory?.(slug || '');
  };

  const handleSelectSubCategory = slug => {
    onSelectSubCategory?.(slug || '');
  };

  const renderCategoryCard = category => {
    if (!category?.slug) return null;
    const { url, alt, unoptimized } = resolveImage(category);
    const isActive = activeCategory === category.slug;

    return (
      <button
        key={category.slug}
        type="button"
        className={`${styles.categoryCard} ${isActive ? styles.categoryCardActive : ''}`}
        onClick={() => handleSelectCategory(category.slug)}
        aria-label={`مشاهده دسته ${category.name || category.title || ''}`}
        aria-current={isActive ? 'true' : undefined}
      >
        <div className={styles.iconWrapper}>
          <Image
            src={url}
            alt={alt}
            width={64}
            height={64}
            unoptimized={unoptimized}
          />
        </div>
        <span className={styles.categoryName}>{category.name || category.title}</span>
      </button>
    );
  };

  if (!selectedCategory) {
    return (
      <section className={styles.categoriesSection} aria-label="دسته‌بندی محصولات">
        <BaseSlider
          items={categories}
          renderItem={renderCategoryCard}
          slidesPerView={6}
          breakpoints={CATEGORY_SLIDER_BREAKPOINTS}
          loop={true}
        />
      </section>
    );
  }

  const { url, alt, unoptimized } = resolveImage(selectedCategory);
  const categoryTitle = selectedCategory.name || selectedCategory.title;
  const hasSubs = subCategories.length > 0;
  const backHref = typeof getCategoryHref === 'function' ? getCategoryHref('') : null;

  const renderSubChip = (slug, label) => {
    const isActive = slug ? activeSubCategory === slug : !activeSubCategory;
    const chipClass = `${styles.subChip} ${isActive ? styles.subChipActive : ''}`;
    const href = typeof getSubCategoryHref === 'function' ? getSubCategoryHref(slug) : null;

    if (href) {
      return (
        <Link
          key={slug || '__all__'}
          href={href}
          scroll={false}
          className={chipClass}
          aria-current={isActive ? 'page' : undefined}
        >
          {label}
        </Link>
      );
    }

    return (
      <button
        key={slug || '__all__'}
        type="button"
        className={chipClass}
        onClick={() => handleSelectSubCategory(slug)}
        aria-current={isActive ? 'page' : undefined}
      >
        {label}
      </button>
    );
  };

  return (
    <section
      className={`${styles.categoriesSection} ${styles.selectedState}`}
      aria-label={`دسته‌بندی ${categoryTitle || ''}`}
    >
      <div className={styles.selectedBar}>
        <div className={styles.selectedHeader}>
          <div className={styles.selectedIdentity}>
            <div className={styles.selectedIcon}>
              <Image
                src={url}
                alt={alt}
                width={32}
                height={32}
                unoptimized={unoptimized}
              />
            </div>
            <div className={styles.selectedTitleGroup}>
              <h1 className={styles.selectedTitle}>{categoryTitle}</h1>
              {hasSubs && (
                <span className={styles.selectedSubMeta}>
                  {subCategories.length.toLocaleString('fa-IR')} زیردسته
                </span>
              )}
            </div>
          </div>

          {backHref ? (
            <Link href={backHref} className={styles.backLink}>
              <ArrowRight size={15} aria-hidden="true" />
              <span>همه دسته‌ها</span>
            </Link>
          ) : (
            <button
              type="button"
              className={styles.backLink}
              onClick={() => handleSelectCategory('')}
            >
              <ArrowRight size={15} aria-hidden="true" />
              <span>همه دسته‌ها</span>
            </button>
          )}
        </div>

        {hasSubs && (
          <div
            className={`${styles.subStripWrap} ${canScrollRight ? styles.fadeRight : ''} ${canScrollLeft ? styles.fadeLeft : ''}`}
          >
            {canScrollRight && (
              <button
                type="button"
                className={`${styles.scrollBtn} ${styles.scrollBtnRight}`}
                onClick={() => handleScrollTrack('right')}
                aria-label="اسکرول به راست"
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            )}

            <nav className={styles.subTrack} ref={subTrackRef} aria-label="زیردسته‌ها">
              {renderSubChip('', 'همه')}
              {subCategories.map(sub => renderSubChip(sub.slug, sub.name || sub.title))}
            </nav>

            {canScrollLeft && (
              <button
                type="button"
                className={`${styles.scrollBtn} ${styles.scrollBtnLeft}`}
                onClick={() => handleScrollTrack('left')}
                aria-label="اسکرول به چپ"
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}