/**
 * @file src/app/admin/orders/settlements/page.jsx
 * @description تسویه و آرشیو سفارش‌های بای‌مانی (I11-S)
 *
 * گارد ورود: Purchases.View در ROUTE_PERMISSIONS؛ دکمهٔ بستن فقط با Purchases.Settle.
 * تسویهٔ سفارش‌های قدیمی استرپی جداست و در این صفحه نمی‌آید.
 */

import CourseOrderSettlements from '@/components/admin/Orders/Settlements/CourseOrderSettlements';

export const metadata = {
    title: 'تسویهٔ سفارش‌های سامانه مالی',
    robots: { index: false, follow: false },
};

export default function AdminCourseOrderSettlementsPage() {
    return <CourseOrderSettlements />;
}
