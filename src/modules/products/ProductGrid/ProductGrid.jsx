'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { MapPin, ChevronDown, Check } from 'lucide-react';
import ProductCard from '@/components/cards/ProductCard/ProductCard';
import CardSkeletonVertical from '@/components/ui/Skeleton/CardSkeletonVertical';
import SortControls from '@/components/ui/SortControls/SortControls';
import NoorRateBadge from '@/components/ui/NoorRateBadge/NoorRateBadge';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import { PRODUCTS_PAGE_SIZE } from '@/lib/constants';
import styles from './ProductGrid.module.scss';

const PAGE_SIZE = PRODUCTS_PAGE_SIZE;

const SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'جدیدترین' }
];

/**
 * ProductGrid - Grid with sorting, pagination, and category/subcategory filtering
 */
const ProductGrid = ({
  initialProducts = [],
  initialMeta = {},
  activeCategory = '',
  activeSubCategory = '',
  origins = [],
  activeOrigin = '',
  onOriginChange,
  sort = 'createdAt:desc',
  onSortChange
}) => {
  const [products, setProducts] = useState(initialProducts || []);
  const [isLoading, setIsLoading] = useState(false);
  const [isOriginMenuOpen, setIsOriginMenuOpen] = useState(false);
  const [page, setPage] = useState(initialMeta?.pagination?.page || 1);
  const [hasMore, setHasMore] = useState(
    (initialMeta?.pagination?.page || 1) < (initialMeta?.pagination?.pageCount || 1)
  );
  const isInitialMount = useRef(true);
  const originDropdownRef = useRef(null);

  useEffect(() => {
    if (!isOriginMenuOpen) return;
    const handleOutsideClick = (event) => {
      if (originDropdownRef.current && !originDropdownRef.current.contains(event.target)) {
        setIsOriginMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOriginMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOriginMenuOpen]);

  const queryBase = useMemo(() => {
    const params = new URLSearchParams();
    if (activeCategory) params.set('category', activeCategory);
    if (activeSubCategory) params.set('sub', activeSubCategory);
    if (activeOrigin) params.set('origin', activeOrigin);
    return params;
  }, [activeCategory, activeSubCategory, activeOrigin]);

  // همگام‌سازی با داده‌های ورودی سرور هنگام تغییر فیلترهای URL
  useEffect(() => {
    setProducts(initialProducts || []);
    const p = initialMeta?.pagination;
    setPage(p?.page || 1);
    setHasMore((p?.page || 1) < (p?.pageCount || 1));
  }, [initialProducts, activeCategory, activeSubCategory, activeOrigin, initialMeta]);

  // Refetch on sort/category/sub/origin change → reset to page 1 and replace products
  useEffect(() => {
    // جلوگیری از اجرای تکراری در بارگذاری اولیه (mount)
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    const controller = new AbortController();
    const refetch = async () => {
      setIsLoading(true);
      setProducts([]); // Clear old products to show skeletons
      try {
        const params = new URLSearchParams(queryBase.toString());
        params.set('page', '1');
        params.set('pageSize', String(PAGE_SIZE));
        params.set('sort', sort);
        const res = await fetch(`/api/products?${params.toString()}`, { signal: controller.signal });
        const result = await res.json();
        if (controller.signal.aborted) return;
        setProducts(Array.isArray(result?.data) ? result.data : []);
        const p = result?.meta?.pagination;
        setPage(p?.page || 1);
        setHasMore((p?.page || 1) < (p?.pageCount || 1));
      } catch (e) {
        if (controller.signal.aborted) return;
        console.error('خطا در واکشی محصولات:', e);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    };
    refetch();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, activeCategory, activeSubCategory, activeOrigin]);

  const handleLoadMore = async () => {
    setIsLoading(true);
    try {
      const nextPage = page + 1;
      const params = new URLSearchParams(queryBase.toString());
      params.set('page', String(nextPage));
      params.set('pageSize', String(PAGE_SIZE));
      params.set('sort', sort);
      const response = await fetch(`/api/products?${params.toString()}`);
      const result = await response.json();
      setProducts(prev => [...prev, ...result.data]);
      const p = result?.meta?.pagination;
      setPage(p?.page || nextPage);
      setHasMore((p?.page || nextPage) < (p?.pageCount || 1));
    } catch (error) {
      console.error('خطا در بارگذاری محصولات بیشتر:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const showOriginFilter = Array.isArray(origins) && origins.length > 0 && typeof onOriginChange === 'function';
  const activeOriginLabel = origins.find((origin) => origin.id === activeOrigin)?.label || 'همه شهرها';

  const handleSelectOriginOption = (originId) => {
    setIsOriginMenuOpen(false);
    if (originId !== activeOrigin) {
      onOriginChange?.(originId);
    }
  };

  return (
    <div className={styles.productGridWrapper}>
      {(isLoading || products.length > 0 || showOriginFilter) && (
        <div className={styles.toolbar}>
          <div className={styles.toolbarControls}>


            {showOriginFilter && (
              <div className={styles.originDropdown} ref={originDropdownRef}>
                <button
                  type="button"
                  className={`${styles.originFilter} ${isOriginMenuOpen ? styles.originFilterOpen : ''}`}
                  onClick={() => setIsOriginMenuOpen((prev) => !prev)}
                  aria-haspopup="listbox"
                  aria-expanded={isOriginMenuOpen}
                  aria-label="فیلتر بر اساس شهر مبدأ ارسال"
                >
                  <MapPin size={15} className={styles.originFilterIcon} aria-hidden="true" />
                  <span className={styles.originFilterLabel}>شهر ارسال:</span>
                  <span className={styles.originFilterValue}>{activeOriginLabel}</span>
                  <ChevronDown
                    size={15}
                    className={`${styles.originChevron} ${isOriginMenuOpen ? styles.originChevronOpen : ''}`}
                    aria-hidden="true"
                  />
                </button>

                {isOriginMenuOpen && (
                  <ul className={styles.originMenu} role="listbox" aria-label="انتخاب شهر مبدأ ارسال">
                    <li role="option" aria-selected={!activeOrigin}>
                      <button
                        type="button"
                        className={`${styles.originOption} ${!activeOrigin ? styles.originOptionActive : ''}`}
                        onClick={() => handleSelectOriginOption('')}
                      >
                        <span>همه شهرها</span>
                        {!activeOrigin && <Check size={14} className={styles.originOptionCheck} aria-hidden="true" />}
                      </button>
                    </li>
                    {origins.map((origin) => {
                      const isSelected = activeOrigin === origin.id;
                      return (
                        <li key={origin.id} role="option" aria-selected={isSelected}>
                          <button
                            type="button"
                            className={`${styles.originOption} ${isSelected ? styles.originOptionActive : ''}`}
                            onClick={() => handleSelectOriginOption(origin.id)}
                          >
                            <span>{origin.label}</span>
                            {isSelected && <Check size={14} className={styles.originOptionCheck} aria-hidden="true" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
          <NoorRateBadge align="end" />
        </div>
      )}

      {(!isLoading && products.length === 0) ? (
        <div className={styles.emptyWrap}>
          <EmptyState title="هیچ محصولی یافت نشد" />
          {activeOrigin && typeof onOriginChange === 'function' && (
            <button
              type="button"
              className={styles.resetOriginButton}
              onClick={() => onOriginChange('')}
            >
              حذف فیلتر شهر
            </button>
          )}
        </div>
      ) : (
        <>
          <div className={styles.grid}>
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}

            {/* Show skeletons when loading */}
            {isLoading && Array.from({ length: PAGE_SIZE || 6 }).map((_, index) => (
              <CardSkeletonVertical key={`skeleton-${index}`} showDescription={false} />
            ))}
          </div>

          {hasMore && !isLoading && (
            <div className={styles.loadMoreContainer}>
              <button onClick={handleLoadMore} className={styles.loadMoreButton}>
                بارگذاری بیشتر
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ProductGrid;