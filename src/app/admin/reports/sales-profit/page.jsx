/**
 * @file src/app/admin/reports/sales-profit/page.jsx
 * @description گزارش‌های سود فروش بای‌مانی (سفارش‌های فیزیکی و اقلام کالا)
 *
 * گارد ورود: Reports.Financial.View در ROUTE_PERMISSIONS و در پروکسی سروری بای‌مانی.
 */

import { TrendingUp } from 'lucide-react';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import SalesProfitReports from '@/components/admin/Reports/SalesProfitReports';

export const metadata = {
    title: 'گزارش سود فروش',
    robots: { index: false, follow: false },
};

export default function AdminSalesProfitReportsPage() {
    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={TrendingUp}
                title="گزارش سود فروش"
                subtitle="نمای کلی بازه، سود سفارش‌ها و جزئیات کالاها. سود ناخالص سهم هدیه را کم نمی‌کند و پیش از هزینه واقعی ارسال است."
            />
            <SalesProfitReports />
        </AdminPage>
    );
}
