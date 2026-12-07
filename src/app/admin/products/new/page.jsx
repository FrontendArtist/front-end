/**
 * @file src/app/admin/products/new/page.jsx
 * @description صفحه ایجاد محصول جدید – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { Package } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminCategories, getAdminTags } from '@/lib/admin/adminProductsApi';
import ProductForm from '@/components/admin/Products/ProductForm';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';

export const metadata = {
    title: 'محصول جدید',
    robots: { index: false, follow: false },
};

export default async function AdminNewProductPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    // واکشی موازی دسته‌بندی‌ها و تگ‌ها
    const [categories, tags] = await Promise.all([
        getAdminCategories(jwt),
        getAdminTags(jwt),
    ]);

    return (
        <AdminPage variant="form">
            <AdminPageHeader
                icon={Package}
                title="محصول جدید"
                backHref="/admin/products"
                backLabel="بازگشت به لیست"
            />

            <ProductForm categories={categories} tags={tags} />
        </AdminPage>
    );
}
