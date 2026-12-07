/**
 * @file src/app/admin/articles/page.jsx
 * @description صفحه لیست مقالات در پنل ادمین – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { FileText, Plus } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminArticles } from '@/lib/admin/adminArticlesApi';
import ArticlesTable from '@/components/admin/Articles/ArticlesTable';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'مدیریت مقالات',
    description: 'مدیریت مقالات و وبلاگ سایت',
    robots: { index: false, follow: false },
};

export default async function AdminArticlesPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const { articles, meta, error } = await getAdminArticles(jwt, { page: 1, pageSize: 50 });

    const countText = meta?.pagination
        ? `${new Intl.NumberFormat('fa-IR').format(meta.pagination.total)} مقاله`
        : undefined;

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={FileText}
                title="مدیریت مقالات"
                count={countText}
                actions={
                    <AdminButton variant="primary" href="/admin/articles/new" icon={Plus}>
                        مقاله جدید
                    </AdminButton>
                }
            />

            {error && (
                <AdminErrorState message="اتصال به سرور ناموفق بود. لطفاً مطمئن شوید Strapi در حال اجراست." />
            )}

            {!error && <ArticlesTable initialArticles={articles} initialMeta={meta} />}
        </AdminPage>
    );
}
