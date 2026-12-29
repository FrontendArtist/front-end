'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { MapPin, ChevronDown, Check, ArrowUpDown, X } from 'lucide-react';
import ProductCard from '@/components/cards/ProductCard/ProductCard';
import CardSkeletonVertical from '@/components/ui/Skeleton/CardSkeletonVertical';
import NoorRateBadge from '@/components/ui/NoorRateBadge/NoorRateBadge';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import { PRODUCTS_PAGE_SIZE } from '@/lib/constants';
import { DEFAULT_PRODUCT_SORT, PRODUCT_SORT_OPTIONS } from '@/lib/productSort';
import styles from './ProductGrid.module.scss';

const PAGE_SIZE = PRODUCTS_PAGE_SIZE;

/**
 * ProductGrid - Grid with sorting, pagination, and category/subcategory filtering
 */
const ProductGrid = ({
  initialProducts = [],
  initialMeta = {},
  activeCategory = '',
  activeSubCategory = '',
  regions = [],
  activeRegionCode = '',
  onRegionChange,
  sort = DEFAULT_PRODUCT_SORT,
  onSortChange
}) => {
  const [products, setProducts] = useState(initialProducts || []);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isOriginMenuOpen, setIsOriginMenuOpen] = useState(false);
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [page, setPage] = useState(initialMeta?.pagination?.page || 1);
  const [hasMore, setHasMore] = useState(
    (initialMeta?.pagination?.page || 1) < (initialMeta?.pagination?.pageCount || 1)
  );
  const [totalCount, setTotalCount] = useState(
    typeof initialMeta?.pagination?.total === 'number' ? initialMeta.pagination.total : null
  );
  const isInitialMount = useRef(true);
  const prevInitialProductsRef = useRef(initialProducts);
  const originDropdownRef = useRef(null);
  const sortDropdownRef = useRef(null);

  useEffect(() => {
    if (!isOriginMenuOpen && !isSortMenuOpen) return;
    const handleOutsideClick = (event) => {
      if (
        isOriginMenuOpen &&
        originDropdownRef.current &&
        !originDropdownRef.current.contains(event.target)
      ) {
        setIsOriginMenuOpen(false);
      }
      if (
        isSortMenuOpen &&
        sortDropdownRef.current &&
        !sortDropdownRef.current.contains(event.target)
      ) {
        setIsSortMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOriginMenuOpen(false);
        setIsSortMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOriginMenuOpen, isSortMenuOpen]);

  const queryBase = useMemo(() => {
    const params = new URLSearchParams();
    if (activeCategory) params.set('category', activeCategory);
    if (activeSubCategory) params.set('sub', activeSubCategory);
    if (activeRegionCode) params.set('regionCode', activeRegionCode);
    return params;
  }, [activeCategory, activeSubCategory, activeRegionCode]);

  // همگام‌سازی با داده‌های ورودی سرور هنگام تغییر فیلترهای URL
  useEffect(() => {
    setProducts(initialProducts || []);
    const p = initialMeta?.pagination;
    setPage(p?.page || 1);
    setHasMore((p?.page || 1) < (p?.pageCount || 1));
    setTotalCount(typeof p?.total === 'number' ? p.total : null);
    setIsLoading(false);
  }, [initialProducts, initialMeta]);

  // Refetch on sort/category/sub/region change → reset to page 1 and replace products
  useEffect(() => {
    // جلوگیری از اجرای تکراری در بارگذاری اولیه (mount)
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    // اگر در همین رندر داده جدید SSR رسیده، نیازی به واکشی مجدد کلاینتی نیست
    if (prevInitialProductsRef.current !== initialProducts) {
      return;
    }

    const controller = new AbortController();
    const refetch = async () => {
      setIsLoading(true);
      setErrorMessage('');
      setProducts([]); // Clear old products to show skeletons
      try {
        const params = new URLSearchParams(queryBase.toString());
        params.set('page', '1');
        params.set('pageSize', String(PAGE_SIZE));
        params.set('sort', sort);
        const res = await fetch(`/api/products?${params.toString()}`, { signal: controller.signal });
        const result = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setProducts([]);
          setHasMore(false);
          setTotalCount(0);
          setErrorMessage(result?.error || 'دریافت محصولات در حال حاضر ممکن نیست.');
          return;
        }
        setProducts(Array.isArray(result?.data) ? result.data : []);
        const p = result?.meta?.pagination;
        setPage(p?.page || 1);
        setHasMore((p?.page || 1) < (p?.pageCount || 1));
        if (typeof p?.total === 'number') {
          setTotalCount(p.total);
        }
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
  }, [sort, activeCategory, activeSubCategory, activeRegionCode]);

  useEffect(() => {
    prevInitialProductsRef.current = initialProducts;
  }, [initialProducts]);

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
      if (!response.ok) {
        setErrorMessage(result?.error || 'بارگذاری محصولات بیشتر ممکن نیست.');
        return;
      }
      setErrorMessage('');
      setProducts(prev => [...prev, ...result.data]);
      const p = result?.meta?.pagination;
      setPage(p?.page || nextPage);
      setHasMore((p?.page || nextPage) < (p?.pageCount || 1));
      if (typeof p?.total === 'number') {
        setTotalCount(p.total);
      }
    } catch (error) {
      console.error('خطا در بارگذاری محصولات بیشتر:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const showSortControls = typeof onSortChange === 'function';
  const showRegionFilter = Array.isArray(regions) && regions.length > 0 && typeof onRegionChange === 'function';
  const activeRegionLabel = regions.find((region) => region.code === activeRegionCode)?.label || 'همه مناطق';
  const activeSortLabel =
    PRODUCT_SORT_OPTIONS.find((opt) => opt.value === sort)?.label || PRODUCT_SORT_OPTIONS[0].label;

  const handleSelectRegionOption = (regionCode) => {
    setIsOriginMenuOpen(false);
    if (regionCode !== activeRegionCode) {
      onRegionChange?.(regionCode);
    }
  };

  const handleSelectSortOption = (sortValue) => {
    setIsSortMenuOpen(false);
    if (sortValue !== sort) {
      onSortChange?.(sortValue);
    }
  };

  const toggleOriginMenu = () => {
    setIsSortMenuOpen(false);
    setIsOriginMenuOpen((prev) => !prev);
  };

  const toggleSortMenu = () => {
    setIsOriginMenuOpen(false);
    setIsSortMenuOpen((prev) => !prev);
  };

  return (
    <div className={styles.productGridWrapper}>
      {(isLoading || products.length > 0 || showRegionFilter || showSortControls) && (
        <div className={styles.toolbar}>
          <div className={styles.toolbarMain}>
            {showSortControls && (
              <>
                <div className={styles.desktopSort} role="group" aria-label="مرتب‌سازی محصولات">
                  <span className={styles.sortHeading}>
                    <ArrowUpDown size={14} aria-hidden="true" />
                    <span className={styles.sortHeadingText}>مرتب‌سازی:</span>
                  </span>
                  {PRODUCT_SORT_OPTIONS.map((option) => {
                    const isActive = sort === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          if (!isActive) onSortChange(option.value);
                        }}
                        aria-pressed={isActive}
                        className={`${styles.sortTab} ${isActive ? styles.sortTabActive : ''}`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>

                <div className={`${styles.dropdown} ${styles.mobileSortDropdown}`} ref={sortDropdownRef}>
                  <button
                    type="button"
                    className={`${styles.controlTrigger} ${isSortMenuOpen ? styles.controlTriggerOpen : ''}`}
                    onClick={toggleSortMenu}
                    aria-haspopup="listbox"
                    aria-expanded={isSortMenuOpen}
                    aria-label="مرتب‌سازی محصولات"
                  >
                    <span className={styles.controlInner}>
                      <ArrowUpDown size={14} className={styles.controlIcon} aria-hidden="true" />
                      <span className={styles.controlValue}>{activeSortLabel}</span>
                    </span>
                    <ChevronDown
                      size={14}
                      className={`${styles.chevron} ${isSortMenuOpen ? styles.chevronOpen : ''}`}
                      aria-hidden="true"
                    />
                  </button>

                  {isSortMenuOpen && (
                    <ul
                      className={`${styles.dropdownMenu} ${styles.dropdownMenuStart}`}
                      role="listbox"
                      aria-label="انتخاب ترتیب نمایش"
                    >
                      {PRODUCT_SORT_OPTIONS.map((option) => {
                        const isSelected = sort === option.value;
                        return (
                          <li key={option.value} role="option" aria-selected={isSelected}>
                            <button
                              type="button"
                              className={`${styles.dropdownOption} ${isSelected ? styles.dropdownOptionActive : ''}`}
                              onClick={() => handleSelectSortOption(option.value)}
                            >
                              <span>{option.label}</span>
                              {isSelected && <Check size={14} className={styles.optionCheck} aria-hidden="true" />}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </>
            )}

            {showRegionFilter && (
              <div className={`${styles.dropdown} ${styles.originDropdown}`} ref={originDropdownRef}>
                <div
                  className={`${styles.originGroup} ${activeRegionCode ? styles.originGroupActive : ''} ${isOriginMenuOpen ? styles.originGroupOpen : ''}`}
                >
                  <button
                    type="button"
                    className={styles.originTrigger}
                    onClick={toggleOriginMenu}
                    aria-haspopup="listbox"
                    aria-expanded={isOriginMenuOpen}
                    aria-label="فیلتر بر اساس منطقه ارسال"
                  >
                    <span className={styles.controlInner}>
                      <MapPin size={14} className={styles.controlIcon} aria-hidden="true" />
                      <span className={styles.originPrefix}>منطقه ارسال:</span>
                      <span className={styles.controlValue}>{activeRegionLabel}</span>
                    </span>
                    <ChevronDown
                      size={14}
                      className={`${styles.chevron} ${isOriginMenuOpen ? styles.chevronOpen : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                  {activeRegionCode && (
                    <button
                      type="button"
                      className={styles.originClearBtn}
                      onClick={() => handleSelectRegionOption('')}
                      aria-label="حذف فیلتر منطقه"
                      title="حذف فیلتر منطقه"
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  )}
                </div>

                {isOriginMenuOpen && (
                  <ul
                    className={`${styles.dropdownMenu} ${styles.dropdownMenuEnd}`}
                    role="listbox"
                    aria-label="انتخاب منطقه ارسال"
                  >
                    <li role="option" aria-selected={!activeRegionCode}>
                      <button
                        type="button"
                        className={`${styles.dropdownOption} ${!activeRegionCode ? styles.dropdownOptionActive : ''}`}
                        onClick={() => handleSelectRegionOption('')}
                      >
                        <span>همه مناطق</span>
                        {!activeRegionCode && <Check size={14} className={styles.optionCheck} aria-hidden="true" />}
                      </button>
                    </li>
                    {regions.map((region) => {
                      const isSelected = activeRegionCode === region.code;
                      return (
                        <li key={region.code} role="option" aria-selected={isSelected}>
                          <button
                            type="button"
                            className={`${styles.dropdownOption} ${isSelected ? styles.dropdownOptionActive : ''}`}
                            onClick={() => handleSelectRegionOption(region.code)}
                          >
                            <span>{region.label}</span>
                            {isSelected && <Check size={14} className={styles.optionCheck} aria-hidden="true" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className={styles.toolbarMeta}>
            {typeof totalCount === 'number' && totalCount > 0 && (
              <span className={styles.resultCount}>
                {totalCount.toLocaleString('fa-IR')} محصول
              </span>
            )}
            <NoorRateBadge align="end" className={styles.noorBadge} />
          </div>
        </div>
      )}

      {(!isLoading && errorMessage && products.length === 0) ? (
        <StatusMessage
          variant="error"
          icon="products"
          title="خطا در دریافت محصولات"
          description={errorMessage}
          action={
            activeRegionCode && typeof onRegionChange === 'function'
              ? {
                label: 'حذف فیلتر منطقه',
                onClick: () => onRegionChange(''),
                variant: 'secondary',
              }
              : undefined
          }
        />
      ) : (!isLoading && products.length === 0) ? (
        <StatusMessage
          variant={activeRegionCode ? 'search' : 'empty'}
          icon="products"
          title="هیچ محصولی یافت نشد"
          description={
            activeRegionCode
              ? 'برای منطقه انتخاب‌شده محصولی موجود نیست. می‌توانید فیلتر منطقه را حذف کنید.'
              : 'در حال حاضر محصولی در این بخش ثبت نشده است.'
          }
          action={
            activeRegionCode && typeof onRegionChange === 'function'
              ? {
                label: 'حذف فیلتر منطقه',
                onClick: () => onRegionChange(''),
                variant: 'secondary',
              }
              : undefined
          }
        />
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