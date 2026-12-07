/**
 * @file src/app/admin/orders/legacy/page.jsx
 * @description سفارش‌های قدیمی استرپی (تومانی) – Server Component (ADMIN-ORDERS-REDESIGN)
 *
 * همان رفتار قبلی سفارش‌های استرپی: تأیید فیش، تغییر وضعیت، حذف گروهی، بستن دوره و آرشیو؛ بدون منطق بای‌مانی.
 * پس از بسته‌شدن همهٔ سفارش‌های باز، فقط‌خواندنی یا حذف از منو (تصمیم بعدی).
 */

import { getServerSession } from 'next-auth/next';
import { History } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getOrders, getStrapiOrdersStats } from '@/lib/admin/adminOrdersApi';
import LegacyOrdersTable from '@/components/admin/Orders/LegacyOrdersTable';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'سفارش‌های قدیمی',
    robots: { index: false, follow: false },
};

export default async function AdminLegacyOrdersPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const [{ orders, meta, error }, stats] = await Promise.all([
        getOrders(jwt, { start: 0, limit: 20, source: 'strapi' }),
        getStrapiOrdersStats(jwt),
    ]);
    const totalCount = meta?.pagination?.total ?? stats?.totalOrders ?? (orders?.length || 0);

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={History}
                title="سفارش‌های قدیمی"
                subtitle="سفارش‌های تومانی پیش از سامانه مالی (کارت‌به‌کارت، آنلاین، رایگان)"
                count={totalCount > 0 ? `${new Intl.NumberFormat('fa-IR').format(totalCount)} سفارش` : undefined}
            />

            {error && (
                <AdminErrorState message="اتصال به سرور ناموفق بود. لطفاً مطمئن شوید Strapi در حال اجراست." />
            )}

            {!error && (
                <LegacyOrdersTable
                    initialOrders={orders}
                    initialMeta={meta}
                    initialStats={stats?.statusCounts || null}
                    settlementStats={stats}
                />
            )}
        </AdminPage>
    );
}
