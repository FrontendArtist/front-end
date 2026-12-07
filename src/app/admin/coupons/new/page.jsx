/**
 * @file src/app/admin/coupons/new/page.jsx
 * @description صفحه ایجاد کد تخفیف جدید – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { Ticket } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminProducts } from '@/lib/admin/adminProductsApi';
import { getAdminCoursesAll } from '@/lib/admin/adminCoursesApi';
import CouponForm from '@/components/admin/Coupons/CouponForm';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';

export const metadata = {
    title: 'ایجاد کد تخفیف جدید | پنل ادمین',
    robots: { index: false, follow: false },
};

export default async function AdminNewCouponPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    // واکشی موازی لیست محصولات و دوره‌ها جهت انتخاب در فرم
    const [productsRes, coursesRes] = await Promise.all([
        getAdminProducts(jwt, { pageSize: 200 }),
        getAdminCoursesAll(jwt, { pageSize: 200 }),
    ]);

    const allProducts = productsRes?.products || [];
    const allCourses = coursesRes?.courses || [];

    return (
        <AdminPage variant="form">
            <AdminPageHeader
                icon={Ticket}
                title="ایجاد کد تخفیف جدید"
                backHref="/admin/coupons"
                backLabel="بازگشت به لیست"
            />

            <CouponForm
                allProducts={allProducts}
                allCourses={allCourses}
                isEdit={false}
            />
        </AdminPage>
    );
}
