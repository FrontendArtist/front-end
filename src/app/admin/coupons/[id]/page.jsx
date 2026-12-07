/**
 * @file src/app/admin/coupons/[id]/page.jsx
 * @description صفحه ویرایش کد تخفیف – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { Ticket } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminCouponById } from '@/lib/admin/adminCouponsApi';
import { getAdminProducts } from '@/lib/admin/adminProductsApi';
import { getAdminCoursesAll } from '@/lib/admin/adminCoursesApi';
import CouponForm from '@/components/admin/Coupons/CouponForm';
import { notFound } from 'next/navigation';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminBadge from '@/components/admin/Shared/AdminBadge';

export async function generateMetadata({ params }) {
    const { id } = await params;
    return {
        title: `ویرایش کد تخفیف (${id}) | پنل ادمین`,
        robots: { index: false, follow: false },
    };
}

export default async function AdminEditCouponPage({ params }) {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    // واکشی موازی: کد تخفیف + لیست محصولات + لیست دوره‌ها
    const [coupon, productsRes, coursesRes] = await Promise.all([
        getAdminCouponById(jwt, id),
        getAdminProducts(jwt, { pageSize: 200 }),
        getAdminCoursesAll(jwt, { pageSize: 200 }),
    ]);

    if (!coupon) {
        notFound();
    }

    const allProducts = productsRes?.products || [];
    const allCourses = coursesRes?.courses || [];

    return (
        <AdminPage variant="form">
            <AdminPageHeader
                icon={Ticket}
                title={`ویرایش کد تخفیف: ${coupon.code}`}
                backHref="/admin/coupons"
                backLabel="بازگشت به لیست"
                actions={
                    <AdminBadge variant={coupon.isActive ? 'success' : 'error'}>
                        {coupon.isActive ? 'فعال' : 'غیرفعال'}
                    </AdminBadge>
                }
            />

            <CouponForm
                initialData={coupon}
                allProducts={allProducts}
                allCourses={allCourses}
                isEdit={true}
            />
        </AdminPage>
    );
}
