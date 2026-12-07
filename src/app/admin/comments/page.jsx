import { getServerSession } from 'next-auth/next';
import { MessageSquare } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminComments } from '@/lib/admin/adminCommentsApi';
import CommentsManager from '@/components/admin/Comments/CommentsManager';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'مدیریت نظرات',
    robots: { index: false, follow: false },
};

export default async function AdminCommentsPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const { comments, meta, error } = await getAdminComments(jwt, { page: 1, pageSize: 50 });

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={MessageSquare}
                title="مدیریت نظرات کاربران"
            />

            {error ? (
                <AdminErrorState message="خطا در دریافت لیست نظرات. لطفاً ارتباط با سرور را بررسی کرده و صفحه را مجدداً بارگذاری کنید." />
            ) : (
                <CommentsManager initialComments={comments} initialMeta={meta} />
            )}
        </AdminPage>
    );
}
