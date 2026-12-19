import { getServerSession } from 'next-auth/next';
import { ArrowUpDown, Package } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getAdminSortableProducts } from '@/lib/admin/adminProductsApi';
import ProductSortManager from '@/components/admin/Products/ProductSortManager';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import AdminButton from '@/components/admin/Shared/AdminButton';
import { AdminErrorState } from '@/components/admin/Shared/AdminStates';

export const metadata = {
    title: 'چیدمان محصولات',
    description: 'مرتب‌سازی دستی ترتیب نمایش محصولات در فروشگاه',
    robots: { index: false, follow: false },
};

export default async function AdminProductSortPage() {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    const { products, error } = await getAdminSortableProducts(jwt);

    const countText = !error
        ? `${new Intl.NumberFormat('fa-IR').format(products.length)} محصول`
        : undefined;

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={ArrowUpDown}
                title="چیدمان محصولات"
                count={countText}
                actions={
                    <AdminButton variant="secondary" href="/admin/products" icon={Package}>
                        لیست محصولات
                    </AdminButton>
                }
            />

            {error && (
                <AdminErrorState message="اتصال به سرور ناموفق بود. لطفاً مطمئن شوید Strapi در حال اجراست." />
            )}

            {!error && <ProductSortManager initialProducts={products} />}
        </AdminPage>
    );
}
