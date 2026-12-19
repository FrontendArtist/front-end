'use client';

import { useRef, useState, useEffect, useCallback } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { LayoutGrid, CornerDownLeft, ChevronLeft, ChevronRight } from 'lucide-react';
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

function useHorizontalStrip(activeKey, enabled) {
  const trackRef = useRef(null);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = trackRef.current;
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
    if (!enabled) {
      setCanScrollRight(false);
      setCanScrollLeft(false);
      return;
    }

    const el = trackRef.current;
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
  }, [enabled, activeKey, updateScrollButtons]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || !enabled) return;

    const activeEl = el.querySelector('[data-active="true"]');
    if (!activeEl) return;

    const containerRect = el.getBoundingClientRect();
    const itemRect = activeEl.getBoundingClientRect();
    if (itemRect.left < containerRect.left) {
      el.scrollBy({ left: itemRect.left - containerRect.left - 16, behavior: 'smooth' });
    } else if (itemRect.right > containerRect.right) {
      el.scrollBy({ left: itemRect.right - containerRect.right + 16, behavior: 'smooth' });
    }
  }, [activeKey, enabled]);

  const scrollTrack = useCallback((direction) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({
      left: direction === 'left' ? -220 : 220,
      behavior: 'smooth',
    });
  }, []);

  return { trackRef, canScrollRight, canScrollLeft, scrollTrack };
}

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

  const hasSelected = Boolean(selectedCategory);
  const hasSubs = subCategories.length > 0;

  const catStrip = useHorizontalStrip(activeCategory, hasSelected);
  const subStrip = useHorizontalStrip(activeSubCategory, hasSelected && hasSubs);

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

  const categoryTitle = selectedCategory.name || selectedCategory.title;
  const activeSubObj = subCategories.find(sub => sub.slug === activeSubCategory);
  const headingText = activeSubObj
    ? `${categoryTitle} - ${activeSubObj.name || activeSubObj.title}`
    : categoryTitle;
  const allCatsHref = typeof getCategoryHref === 'function' ? getCategoryHref('') : null;

  const renderCompactCategory = (cat) => {
    if (!cat?.slug) return null;
    const { url, alt, unoptimized } = resolveImage(cat);
    const isActive = cat.slug === activeCategory;
    const label = cat.name || cat.title;
    const itemClass = `${styles.compactCatItem} ${isActive ? styles.compactCatActive : ''}`;
    const href = typeof getCategoryHref === 'function' ? getCategoryHref(cat.slug) : null;

    const content = (
      <>
        <span className={styles.compactCatIcon}>
          <Image
            src={url}
            alt={alt}
            width={22}
            height={22}
            unoptimized={unoptimized}
          />
        </span>
        <span className={styles.compactCatName}>{label}</span>
        {isActive && hasSubs && <span className={styles.compactCatDot} aria-hidden="true" />}
      </>
    );

    if (href) {
      return (
        <Link
          key={cat.slug}
          href={href}
          scroll={false}
          className={itemClass}
          data-active={isActive ? 'true' : undefined}
          aria-current={isActive && !activeSubCategory ? 'page' : isActive ? 'true' : undefined}
        >
          {content}
        </Link>
      );
    }

    return (
      <button
        key={cat.slug}
        type="button"
        className={itemClass}
        onClick={() => handleSelectCategory(cat.slug)}
        data-active={isActive ? 'true' : undefined}
        aria-current={isActive && !activeSubCategory ? 'page' : isActive ? 'true' : undefined}
      >
        {content}
      </button>
    );
  };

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
          data-active={isActive ? 'true' : undefined}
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
        data-active={isActive ? 'true' : undefined}
        aria-current={isActive ? 'page' : undefined}
      >
        {label}
      </button>
    );
  };

  const allCatsContent = (
    <>
      <span className={styles.compactCatIcon}>
        <LayoutGrid size={15} aria-hidden="true" />
      </span>
      <span className={styles.compactCatName}>همه</span>
    </>
  );

  return (
    <section
      className={`${styles.categoriesSection} ${styles.selectedState}`}
      aria-label={`دسته‌بندی ${categoryTitle || ''}`}
    >
      <h1 className={styles.srOnly}>{headingText}</h1>

      <div className={styles.selectedBar}>
        {/* Tier 1: Compact Main Categories Rail */}
        <div
          className={`${styles.catStripWrap} ${catStrip.canScrollRight ? styles.fadeRight : ''} ${catStrip.canScrollLeft ? styles.fadeLeft : ''}`}
        >
          {catStrip.canScrollRight && (
            <button
              type="button"
              className={`${styles.scrollBtn} ${styles.scrollBtnRight}`}
              onClick={() => catStrip.scrollTrack('right')}
              aria-label="اسکرول دسته‌ها به راست"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          )}

          <nav className={styles.catTrack} ref={catStrip.trackRef} aria-label="دسته‌بندی‌های اصلی">
            {allCatsHref ? (
              <Link
                href={allCatsHref}
                className={`${styles.compactCatItem} ${styles.compactCatAll}`}
              >
                {allCatsContent}
              </Link>
            ) : (
              <button
                type="button"
                className={`${styles.compactCatItem} ${styles.compactCatAll}`}
                onClick={() => handleSelectCategory('')}
              >
                {allCatsContent}
              </button>
            )}

            {normalizedCategories.map(renderCompactCategory)}
          </nav>

          {catStrip.canScrollLeft && (
            <button
              type="button"
              className={`${styles.scrollBtn} ${styles.scrollBtnLeft}`}
              onClick={() => catStrip.scrollTrack('left')}
              aria-label="اسکرول دسته‌ها به چپ"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Tier 2: Subcategories of the Active Category */}
        {hasSubs && (
          <div className={styles.subRow}>
            <span className={styles.subLabel}>
              <CornerDownLeft size={13} className={styles.subLabelIcon} aria-hidden="true" />
              <span>زیردسته‌ها:</span>
            </span>

            <div
              className={`${styles.subStripWrap} ${subStrip.canScrollRight ? styles.fadeRight : ''} ${subStrip.canScrollLeft ? styles.fadeLeft : ''}`}
            >
              {subStrip.canScrollRight && (
                <button
                  type="button"
                  className={`${styles.scrollBtn} ${styles.scrollBtnRight}`}
                  onClick={() => subStrip.scrollTrack('right')}
                  aria-label="اسکرول زیردسته‌ها به راست"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              )}

              <nav
                className={styles.subTrack}
                ref={subStrip.trackRef}
                aria-label={`زیردسته‌های ${categoryTitle}`}
              >
                {renderSubChip('', 'همه')}
                {subCategories.map(sub => renderSubChip(sub.slug, sub.name || sub.title))}
              </nav>

              {subStrip.canScrollLeft && (
                <button
                  type="button"
                  className={`${styles.scrollBtn} ${styles.scrollBtnLeft}`}
                  onClick={() => subStrip.scrollTrack('left')}
                  aria-label="اسکرول زیردسته‌ها به چپ"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
