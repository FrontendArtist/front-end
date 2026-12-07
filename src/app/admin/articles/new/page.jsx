/**
 * @file src/app/admin/articles/new/page.jsx
 * @description صفحه ایجاد مقاله جدید
 */

import { getServerSession } from 'next-auth/next';
import { FileText } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminArticlesCategories } from '@/lib/admin/adminArticlesApi';
import { getAdminTags, getAdminProductOptions } from '@/lib/admin/adminProductsApi';
import { getAdminCourses } from '@/lib/admin/adminCoursesApi';
import ArticleForm from '@/components/admin/Articles/ArticleForm';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';

export const metadata = {
    title: 'مقاله جدید',
    robots: { index: false, follow: false },
};

export default async function NewArticlePage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const [categories, tags, courses, products] = await Promise.all([
        getAdminArticlesCategories(jwt),
        getAdminTags(jwt),
        getAdminCourses(jwt),
        getAdminProductOptions(jwt),
    ]);

    return (
        <AdminPage variant="form">
            <AdminPageHeader
                icon={FileText}
                title="ایجاد مقاله جدید"
                subtitle="اطلاعات مقاله را با دقت وارد کنید و محتوای آن را در ویرایشگر قالب‌بندی کنید."
                backHref="/admin/articles"
                backLabel="بازگشت به لیست"
            />

            <ArticleForm
                availableCategories={categories}
                availableTags={tags}
                availableCourses={courses}
                availableProducts={products}
            />
        </AdminPage>
    );
}
