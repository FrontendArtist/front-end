/**
 * @file src/app/admin/products/[id]/page.jsx
 * @description صفحه ویرایش محصول – Server Component
 *
 * پارامتر `id` در اینجا همان documentId محصول در Strapi v5 است.
 */

import { getServerSession } from 'next-auth/next';
import { Package } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminProductById, getAdminCategories, getAdminTags, getAdminShippingOrigins } from '@/lib/admin/adminProductsApi';
import ProductForm from '@/components/admin/Products/ProductForm';
import { notFound } from 'next/navigation';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminBadge from '@/components/admin/Shared/AdminBadge';

export async function generateMetadata({ params }) {
    const { id } = await params;
    return {
        title: `ویرایش محصول (${id})`,
        robots: { index: false, follow: false },
    };
}

export default async function AdminEditProductPage({ params }) {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    // واکشی موازی: محصول + دسته‌ها + تگ‌ها + مبدأهای ارسال
    const [productResult, categories, tags, shippingOrigins] = await Promise.all([
        getAdminProductById(id, jwt),
        getAdminCategories(jwt),
        getAdminTags(jwt),
        getAdminShippingOrigins(jwt),
    ]);

    if (productResult.error || !productResult.product) {
        notFound();
    }

    const { product } = productResult;

    return (
        <AdminPage variant="form">
            <AdminPageHeader
                icon={Package}
                title={`ویرایش: ${product.title}`}
                subtitle={`آخرین ویرایش توسط: ${product.lastEditedBy || 'ثبت نشده'}`}
                backHref="/admin/products"
                backLabel="بازگشت به لیست"
                actions={
                    <AdminBadge variant={product.publishedAt ? 'published' : 'draft'}>
                        {product.publishedAt ? 'منتشر شده' : 'پیش‌نویس'}
                    </AdminBadge>
                }
            />

            <ProductForm
                product={product}
                categories={categories}
                tags={tags}
                shippingOrigins={shippingOrigins}
            />
        </AdminPage>
    );
}
