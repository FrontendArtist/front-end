/**
 * @file src/app/admin/coupons/page.jsx
 * @description صفحه مدیریت کدهای تخفیف در پنل ادمین – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { Plus, Ticket } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminCoupons } from '@/lib/admin/adminCouponsApi';
import CouponsTable from '@/components/admin/Coupons/CouponsTable';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'مدیریت کدهای تخفیف | پنل ادمین',
    description: 'مدیریت، ایجاد و بررسی کدهای تخفیف فروشگاه',
    robots: { index: false, follow: false },
};

export default async function AdminCouponsPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const { coupons, meta, error } = await getAdminCoupons(jwt, { page: 1, pageSize: 50 });

    const countText = meta?.pagination
        ? `${new Intl.NumberFormat('fa-IR').format(meta.pagination.total)} کد تخفیف`
        : undefined;

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={Ticket}
                title="مدیریت کدهای تخفیف"
                subtitle="ایجاد، فعال‌سازی و کنترل سقف مصرف کدهای تخفیف"
                count={countText}
                actions={
                    <AdminButton variant="primary" href="/admin/coupons/new" icon={Plus}>
                        کد تخفیف جدید
                    </AdminButton>
                }
            />

            {error && (
                <AdminErrorState message="اتصال به سرور جهت دریافت کدهای تخفیف ناموفق بود. لطفاً مطمئن شوید Strapi در حال اجراست." />
            )}

            {!error && <CouponsTable initialCoupons={coupons} initialMeta={meta} />}
        </AdminPage>
    );
}
