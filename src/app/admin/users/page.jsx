import { getServerSession } from 'next-auth/next';
import { Users } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getUsers } from '@/lib/admin/adminUsersApi';
import UsersTable from '@/components/admin/Users/UsersTable';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'مدیریت کاربران',
    robots: { index: false, follow: false },
};

export default async function AdminUsersPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    // ── واکشی اولیه کاربران ──────────────────────────────────────────
    const { users, meta, error } = await getUsers(jwt, { pageSize: 50 });

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={Users}
                title="مدیریت کاربران"
            />

            {error ? (
                <AdminErrorState message="خطا در دریافت لیست کاربران. لطفاً دوباره تلاش کنید." />
            ) : (
                <UsersTable initialUsers={users} initialMeta={meta} />
            )}
        </AdminPage>
    );
}
