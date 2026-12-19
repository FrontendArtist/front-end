/**
 * Category Listing Page
 * Path: /products/[category]
 * 
 * Data fetched via API Layer abstraction (productsApi.js)
 * Implements Server-Side Rendering (SSR) for optimal SEO
 */

import Breadcrumb from '@/components/ui/BreadCrumb/Breadcrumb';
import { getProductsPaginated, getShippingOrigins } from '@/lib/productsApi';
import { getCategoryTree } from '@/lib/categoriesApi';
import { getProductBreadcrumbs } from '@/lib/breadcrumbs';
import { PRODUCTS_PAGE_SIZE } from '@/lib/constants';
import { normalizeProductSort } from '@/lib/productSort';
import ProductsPageClient from '@/modules/products/ProductsPageClient/ProductsPageClient';
import styles from '../products.module.scss';

export async function generateMetadata({ params }) {
  const { category } = await params;
  return {
    title: `محصولات دسته ${category}`,
    description: `مشاهده محصولات در دسته ${category}`,
  };
}

export default async function CategoryPage({ params, searchParams }) {
  // Await params and searchParams (Next.js 15 requirement)
  const { category } = await params;
  const sp = await searchParams;

  const page = Number(sp?.page || 1);
  const sort = normalizeProductSort(sp?.sort);
  const origin = sp?.origin || '';

  // Fetch category tree and shipping origins
  const [tree, origins] = await Promise.all([
    getCategoryTree(),
    getShippingOrigins(),
  ]);
  const currentCategory = tree.find(c => c.slug === category);

  let subSlugs = [];
  if (currentCategory?.subCategories?.length) {
    subSlugs = currentCategory.subCategories.map(s => s.slug);
  }

  const breadcrumbItems = getProductBreadcrumbs({
    category: currentCategory
  });

  // Fetch products for this category
  // We pass categorySlug to filter by this category (and its subcategories via subSlugs logic in API)
  const { data, meta } = await getProductsPaginated(page, PRODUCTS_PAGE_SIZE, sort, {
    categorySlug: category,
    subSlugs,
    originId: origin || undefined,
  });

  return (
    <main className={styles.main}>
      <div className="container">
        <Breadcrumb items={breadcrumbItems} />

        <ProductsPageClient
          initialProducts={data}
          initialMeta={meta}
          categoriesSnapshot={JSON.stringify(tree)}
          originsSnapshot={JSON.stringify(origins)}
          initialSort={sort}
          initialOrigin={origin}
          initialCategory={category}
          initialSubCategory=""
        />
      </div>
    </main>
  );
}
