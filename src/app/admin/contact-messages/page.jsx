import { getServerSession } from 'next-auth/next';
import { Mail } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getContactMessages } from '@/lib/admin/adminMessagesApi';
import MessagesTable from '@/components/admin/Messages/MessagesTable';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'پیام‌های تماس',
    robots: { index: false, follow: false },
};

export default async function AdminContactMessagesPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const { messages, meta, error } = await getContactMessages(jwt, { page: 1, pageSize: 50 });

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={Mail}
                title="مدیریت پیام‌های تماس"
            />

            {error ? (
                <AdminErrorState message="خطا در دریافت لیست پیام‌های تماس. لطفاً ارتباط با سرور را بررسی کرده و صفحه را مجدداً بارگذاری کنید." />
            ) : (
                <MessagesTable initialMessages={messages} initialMeta={meta} />
            )}
        </AdminPage>
    );
}
