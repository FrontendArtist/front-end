/**
 * @file src/app/admin/articles/[id]/page.jsx
 * @description صفحه ویرایش مقاله
 */

import { getServerSession } from 'next-auth/next';
import { FileText } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminArticleById, getAdminArticlesCategories } from '@/lib/admin/adminArticlesApi';
import { getAdminTags, getAdminProductOptions } from '@/lib/admin/adminProductsApi';
import { getAdminCourses } from '@/lib/admin/adminCoursesApi';
import ArticleForm from '@/components/admin/Articles/ArticleForm';
import { notFound } from 'next/navigation';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminBadge from '@/components/admin/Shared/AdminBadge';

export const metadata = {
    title: 'ویرایش مقاله',
    robots: { index: false, follow: false },
};

export default async function EditArticlePage({ params }) {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    // Fetch the article + all options concurrently
    const [articleData, categories, tags, courses, products] = await Promise.all([
        getAdminArticleById(id, jwt),
        getAdminArticlesCategories(jwt),
        getAdminTags(jwt),
        getAdminCourses(jwt),
        getAdminProductOptions(jwt),
    ]);

    if (articleData.error || !articleData.article) {
        return notFound();
    }

    return (
        <AdminPage variant="form">
            <AdminPageHeader
                icon={FileText}
                title={`ویرایش: ${articleData.article.title}`}
                backHref="/admin/articles"
                backLabel="بازگشت به لیست"
                actions={
                    <AdminBadge variant={articleData.article.publishedAt ? 'published' : 'draft'}>
                        {articleData.article.publishedAt ? 'منتشر شده' : 'پیش‌نویس'}
                    </AdminBadge>
                }
            />

            <ArticleForm
                initialData={articleData.article}
                availableCategories={categories}
                availableTags={tags}
                availableCourses={courses}
                availableProducts={products}
            />
        </AdminPage>
    );
}
