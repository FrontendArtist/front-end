/**
 * @file src/app/admin/categories/page.jsx
 * @description صفحه مدیریت دسته‌بندی‌ها و زیر‌دسته‌های محصولات – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { FolderTree } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminCategoriesList } from '@/lib/admin/adminCategoriesApi';
import CategoriesManager from '@/components/admin/Categories/CategoriesManager';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'مدیریت دسته‌بندی‌ها',
    description: 'ساخت، ویرایش و سازمان‌دهی دسته‌بندی‌ها و زیر‌دسته‌های محصولات',
    robots: { index: false, follow: false },
};

export default async function AdminCategoriesPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const { categories, error } = await getAdminCategoriesList(jwt);

    return (
        <AdminPage variant="list">
            {error ? (
                <>
                    <AdminPageHeader
                        icon={FolderTree}
                        title="مدیریت دسته‌بندی‌ها"
                        subtitle="ساخت، ویرایش و سازمان‌دهی دسته‌ها و زیر‌دسته‌های محصولات"
                    />
                    <AdminErrorState message="اتصال به سرور ناموفق بود. لطفاً مطمئن شوید Strapi در حال اجراست." />
                </>
            ) : (
                <CategoriesManager initialCategories={categories} />
            )}
        </AdminPage>
    );
}
