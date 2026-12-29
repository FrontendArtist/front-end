/**
 * @file src/app/admin/products/page.jsx
 * @description صفحه لیست محصولات در پنل ادمین – Server Component
 */

import { getServerSession } from 'next-auth/next';
import { Package, Plus } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminProducts, getAdminShippingOrigins } from '@/lib/admin/adminProductsApi';
import ProductsTable from '@/components/admin/Products/ProductsTable';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'مدیریت محصولات',
    description: 'مدیریت لیست محصولات فروشگاه',
    robots: { index: false, follow: false },
};

export default async function AdminProductsPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const [{ products, meta, error }, origins] = await Promise.all([
        getAdminProducts(jwt, { page: 1, pageSize: 50 }),
        getAdminShippingOrigins(jwt),
    ]);

    const countText = meta?.pagination
        ? `${new Intl.NumberFormat('fa-IR').format(meta.pagination.total)} محصول`
        : undefined;

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={Package}
                title="مدیریت محصولات"
                count={countText}
                actions={
                    <AdminButton variant="primary" href="/admin/products/new" icon={Plus}>
                        محصول جدید
                    </AdminButton>
                }
            />

            {error && (
                <AdminErrorState message="اتصال به سرور ناموفق بود. لطفاً مطمئن شوید Strapi در حال اجراست." />
            )}

            {!error && <ProductsTable initialProducts={products} initialMeta={meta} origins={origins} />}
        </AdminPage>
    );
}
