'use client';

import { useMemo } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import ProductGrid from '@/modules/products/ProductGrid/ProductGrid';
import CategoryFilter from './components/CategoryFilter';
import { DEFAULT_PRODUCT_SORT, normalizeProductSort } from '@/lib/productSort';

export default function ProductsPageClient({
  initialProducts = [],
  initialMeta = {},
  categoriesSnapshot = '[]',
  regionsSnapshot = '[]',
  initialSort = DEFAULT_PRODUCT_SORT,
  initialRegionCode = '',
  initialCategory = '',
  initialSubCategory = ''
}) {
  const categories = useMemo(() => {
    try { return JSON.parse(categoriesSnapshot) || []; } catch { return []; }
  }, [categoriesSnapshot]);

  const regions = useMemo(() => {
    try { return JSON.parse(regionsSnapshot) || []; } catch { return []; }
  }, [regionsSnapshot]);

  const searchParams = useSearchParams();
  const router = useRouter();

  // Category and subcategory now come from path params (SSR-provided)
  const category = initialCategory || '';
  const sub = initialSubCategory || '';
  const sort = normalizeProductSort(searchParams.get('sort') || initialSort);
  const regionCode = searchParams.get('regionCode') ?? initialRegionCode ?? '';

  const buildBasePath = (catSlug = category, subSlug = sub) =>
    catSlug ? `/products/${catSlug}${subSlug ? `/${subSlug}` : ''}` : '/products';

  const buildFilterHref = (catSlug = '', subSlug = '') => {
    const params = new URLSearchParams();
    const currentSort = searchParams.get('sort');
    if (currentSort) params.set('sort', currentSort);
    if (regionCode) params.set('regionCode', regionCode);
    const basePath = buildBasePath(catSlug, subSlug);
    const query = params.toString();
    return query ? `${basePath}?${query}` : basePath;
  };

  const handleSelectCategory = (catSlug) => {
    const params = new URLSearchParams();
    const currentSort = searchParams.get('sort');
    if (currentSort) params.set('sort', currentSort);
    if (regionCode) params.set('regionCode', regionCode);

    const basePath = buildBasePath(catSlug, '');
    const query = params.toString();
    router.push(query ? `${basePath}?${query}` : basePath, { scroll: false });
  };

  const handleSelectSub = (subSlug) => {
    const params = new URLSearchParams();
    const currentSort = searchParams.get('sort');
    if (currentSort) params.set('sort', currentSort);
    if (regionCode) params.set('regionCode', regionCode);

    const basePath = buildBasePath(category, subSlug);
    const query = params.toString();
    const fullPath = query ? `${basePath}?${query}` : basePath;
    router.push(fullPath, { scroll: false });
  };

  const handleChangeSort = (nextSort) => {
    const normalized = normalizeProductSort(nextSort);
    const params = new URLSearchParams(searchParams.toString());
    if (normalized === DEFAULT_PRODUCT_SORT) {
      params.delete('sort');
    } else {
      params.set('sort', normalized);
    }
    params.delete('page');
    const query = params.toString();
    const basePath = buildBasePath();
    router.replace(query ? `${basePath}?${query}` : basePath, { scroll: false });
  };

  const handleChangeRegion = (nextRegionCode) => {
    const params = new URLSearchParams(searchParams.toString());
    if (nextRegionCode) {
      params.set('regionCode', nextRegionCode);
    } else {
      params.delete('regionCode');
    }
    params.delete('origin');
    params.delete('page');
    const query = params.toString();
    const basePath = buildBasePath();
    router.replace(query ? `${basePath}?${query}` : basePath, { scroll: false });
  };

  return (
    <>
      <CategoryFilter
        categories={categories}
        activeCategory={category}
        activeSubCategory={sub}
        onSelectCategory={handleSelectCategory}
        onSelectSubCategory={handleSelectSub}
        getCategoryHref={(catSlug) => buildFilterHref(catSlug, '')}
        getSubCategoryHref={(subSlug) => buildFilterHref(category, subSlug)}
      />

      <ProductGrid
        initialProducts={initialProducts}
        initialMeta={initialMeta}
        activeCategory={category}
        activeSubCategory={sub}
        regions={regions}
        activeRegionCode={regionCode}
        onRegionChange={handleChangeRegion}
        sort={sort}
        onSortChange={handleChangeSort}
      />
    </>
  );
}

