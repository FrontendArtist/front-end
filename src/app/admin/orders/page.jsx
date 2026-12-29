/**
 * @file src/app/admin/orders/page.jsx
 * @description صفحهٔ «سفارش‌ها»: فقط سفارش‌های بای‌مانی (ADMIN-ORDERS-REDESIGN) – Server Component
 *
 * دادهٔ اولیه برای همان فیلترهای آدرس (?tab&q&view) خوانده می‌شود تا رفرش و لینک اشتراکی همان نما را
 * نشان دهند؛ تغییرهای بعدی را کامپوننت کلاینت از /api/admin/byemoney-orders می‌گیرد.
 * سفارش‌های قدیمی استرپی در /admin/orders/legacy هستند. Authorization در layout والد است.
 */

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getByeMoneyAdminOrders, getByeMoneyOrderCounts, getByeMoneyOrderAccessScope, readOrderFilters } from '@/lib/admin/byeMoneyAdminOrders';
import { getAdminShippingOrigins } from '@/lib/admin/adminProductsApi';
import ByeMoneyOrders from '@/components/admin/Orders/ByeMoney/ByeMoneyOrders';

export const metadata = {
    title: 'سفارش‌ها',
    robots: { index: false, follow: false },
};

export default async function AdminOrdersPage({ searchParams }) {
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;
    const filters = readOrderFilters(await searchParams);

    const [list, allShippingOrigins, accessScope] = await Promise.all([
        getByeMoneyAdminOrders(jwt, filters),
        getAdminShippingOrigins(jwt).catch(() => []),
        getByeMoneyOrderAccessScope(jwt).catch(() => null),
    ]);
    const shippingOrigins = accessScope?.isRestricted
        ? allShippingOrigins.filter((origin) =>
            origin?.regionCode && accessScope.allowedRegionCodes.includes(origin.regionCode))
        : allShippingOrigins;
    const counts = await getByeMoneyOrderCounts(jwt, {
        q: filters.q,
        origin: filters.origin,
        actionCount: filters.tab === 'action' && !filters.view ? list.total : undefined,
    });

    return (
        <ByeMoneyOrders
            initialData={{ ...list, counts }}
            initialKey={`${filters.tab}|${filters.q}|${filters.origin || ''}|${filters.view || ''}`}
            shippingOrigins={shippingOrigins}
        />
    );
}
