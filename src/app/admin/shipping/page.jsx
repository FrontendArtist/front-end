/**
 * @file src/app/admin/shipping/page.jsx
 * @description صفحهٔ مدیریت مناطق و مبدأهای ارسال در پنل ادمین (I18 / SHIP-ADMIN-A).
 * گارد ورود: Courses.Manage در ROUTE_PERMISSIONS؛ عملیات تغییردهنده با <Can> و مجوز سرور کنترل می‌شوند.
 */

import { Truck } from 'lucide-react';
import ShippingManager from '@/components/admin/Shipping/ShippingManager';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';

export const metadata = {
    title: 'مدیریت ارسال',
    robots: { index: false, follow: false },
};

export default function AdminShippingPage() {
    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={Truck}
                title="مدیریت ارسال"
                subtitle="مشاهده و مدیریت مناطق و مبدأهای ارسال متصل به سامانهٔ مالی"
            />
            <ShippingManager />
        </AdminPage>
    );
}
