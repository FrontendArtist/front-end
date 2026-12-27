/**
 * Hybrid Route Resolver: Subcategory Listing OR Product Detail Page
 * Path: /products/[category]/[subcategory]
 */

import { notFound, permanentRedirect } from 'next/navigation';
import Breadcrumb from '@/components/ui/BreadCrumb/Breadcrumb';
import { getProductsPaginated, getProductBySlug, getShippingRegions } from '@/lib/productsApi';
import { getCategoryTree } from '@/lib/categoriesApi';
import { getProductBreadcrumbs } from '@/lib/breadcrumbs';
import {
  buildProductMetadata,
  resolveCanonicalProductPath,
  safeDecodeSegment,
} from '@/lib/productPageHelpers';
import { PRODUCTS_PAGE_SIZE } from '@/lib/constants';
import { normalizeProductSort } from '@/lib/productSort';
import ProductsPageClient from '@/modules/products/ProductsPageClient/ProductsPageClient';
import ProductSinglePage from '@/modules/products/ProductSinglePage/ProductSinglePage';
import styles from '../../products.module.scss';

export async function generateMetadata({ params }) {
  const { category, subcategory } = await params;

  const tree = await getCategoryTree();
  const currentCategory = tree.find((c) => c.slug === category);
  const currentSubCategory = currentCategory?.subCategories?.find(
    (s) => s.slug === subcategory
  );

  if (currentSubCategory) {
    return {
      title: `محصولات ${currentSubCategory.name || subcategory}`,
      description: `مشاهده محصولات در زیردسته ${currentSubCategory.name || subcategory} از دسته ${currentCategory?.name || category}`,
    };
  }

  const product = await getProductBySlug(subcategory);
  if (product) {
    return buildProductMetadata(product);
  }

  return {
    title: 'صفحه یافت نشد',
  };
}

export default async function HybridPage({ params, searchParams }) {
  const { category, subcategory } = await params;
  const sp = await searchParams;

  const tree = await getCategoryTree();
  const currentCategory = tree.find((c) => c.slug === category);

  if (!currentCategory) {
    notFound();
  }

  const currentSubCategory = currentCategory.subCategories?.find(
    (s) => s.slug === subcategory
  );

  // CASE 1: Valid Subcategory → Render Listing Page
  if (currentSubCategory) {
    const page = Number(sp?.page || 1);
    const sort = normalizeProductSort(sp?.sort);
    const regionCode = sp?.regionCode || '';

    const breadcrumbItems = getProductBreadcrumbs({
      category: currentCategory,
      subcategory: currentSubCategory,
    });

    const [{ data, meta }, regions] = await Promise.all([
      getProductsPaginated(page, PRODUCTS_PAGE_SIZE, sort, {
        subCategorySlug: subcategory,
        regionCode: regionCode || undefined,
      }),
      getShippingRegions(),
    ]);

    return (
      <main className={styles.main}>
        <div className="container">
          <Breadcrumb items={breadcrumbItems} />

          <ProductsPageClient
            initialProducts={data}
            initialMeta={meta}
            categoriesSnapshot={JSON.stringify(tree)}
            regionsSnapshot={JSON.stringify(regions)}
            initialSort={sort}
            initialRegionCode={regionCode}
            initialCategory={category}
            initialSubCategory={subcategory}
          />
        </div>
      </main>
    );
  }

  // CASE 2: Not a Subcategory → Check if it's a Product
  const product = await getProductBySlug(subcategory);

  if (product) {
    const canonical = resolveCanonicalProductPath(product);
    const decodedCategory = safeDecodeSegment(category);

    if (canonical.subcategorySlug || canonical.categorySlug !== decodedCategory) {
      permanentRedirect(encodeURI(canonical.path));
    }

    return <ProductSinglePage product={product} />;
  }

  // CASE 3: Neither Subcategory nor Product → Not Found
  notFound();
}
