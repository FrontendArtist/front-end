/**
 * @file src/app/admin/page.jsx
 * @description صفحه اصلی داشبورد ادمین – Server Component
 *
 * 📌 نکته مهم معماری:
 *   Authorization قبلاً در layout.jsx انجام شده است.
 *   این صفحه با اطمینان کامل می‌داند که بیننده یک administrator معتبر است.
 *
 * 🔄 جریان داده (Data Flow):
 *   1. session از NextAuth روی سرور واکشی می‌شود.
 *   2. JWT توکن ادمین از session.user.jwt استخراج می‌شود.
 *   3. کاربران، محصولات و بازدید از Strapi خوانده می‌شوند.
 *   4. تعداد سفارش‌ها و «نیاز به اقدام» از بای‌مانی خوانده می‌شود.
 *   5. داده‌های فرمت‌شده به کامپوننت‌های StatsCard پاس داده می‌شوند.
 *
 * 🛡️ Graceful Degradation:
 *   اگر Strapi غیرفعال باشد یا پرمیشن‌ها درست نباشند، adminApi مقدار null
 *   برمی‌گرداند. در این حالت StatsCard با isError=true رندر می‌شود و اپ
 *   کرش نمی‌کند.
 */

import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { getTotalProductsCount } from '@/lib/admin/adminProductsApi';
import { getTotalUsersCount } from '@/lib/admin/adminUsersApi';
import { getByeMoneyAdminOrders } from '@/lib/admin/byeMoneyAdminOrders';
import { getVisitorStats } from '@/lib/admin/adminVisitorApi';
import { getAdminCourseOrderCounts } from '@/lib/byeMoneyApi';
import { LayoutDashboard, ShoppingCart, ListChecks, Users, Package } from 'lucide-react';
import StatsCard from '@/components/admin/StatsCard/StatsCard';
import VisitorAnalyticsSection from '@/components/admin/VisitorAnalytics/VisitorAnalyticsSection';
import RecentUpdates from '@/components/home/RecentUpdates/RecentUpdates';
import AdminPage from '@/components/admin/Shared/AdminPage';
import AdminPageHeader from '@/components/admin/Shared/AdminPageHeader';
import styles from './page.module.scss';

export const metadata = {
    title: 'داشبورد مدیریت',
    description: 'پنل مدیریت سایت – آمار کلی',
    robots: { index: false, follow: false },
};

/**
 * فرمت‌کردن عدد ساده با جداکننده هزارگان فارسی
 *
 * @param {number|null} count
 * @returns {string}
 */
function formatCount(count) {
    if (count === null || count === undefined) return '—';
    return new Intl.NumberFormat('fa-IR').format(count);
}

export default async function AdminDashboardPage() {
    // ─────────────────────────────────────────────────────────────────
    // STEP 1: دریافت session – JWT ادمین برای فراخوانی‌های Strapi
    // layout.jsx از قبل بررسی کرده که این session معتبر است،
    // پس نیازی به guard مجدد نیست.
    // ─────────────────────────────────────────────────────────────────
    const session = await getServerSession(authOptions);
    const jwt = session?.user?.jwt;

    // ─────────────────────────────────────────────────────────────────
    // STEP 2: واکشی موازی آمارها
    // کاربران، محصولات و بازدید از Strapi.
    // کل سفارش و «نیاز به اقدام» از بای‌مانی؛ همان تعریف تب سفارش‌ها.
    // Promise.allSettled تا خطای یکی بقیهٔ کارت‌ها را از کار نیندازد.
    // ─────────────────────────────────────────────────────────────────
    const [productsResult, usersResult, ordersResult, actionResult, visitorStatsResult] = await Promise.allSettled([
        getTotalProductsCount(jwt),
        getTotalUsersCount(jwt),
        getAdminCourseOrderCounts({ jwt }),
        getByeMoneyAdminOrders(jwt, { tab: 'action', start: 0, limit: 1 }),
        getVisitorStats(jwt),
    ]);

    const totalProducts =
        productsResult.status === 'fulfilled' ? productsResult.value : null;

    const totalUsers =
        usersResult.status === 'fulfilled' ? usersResult.value : null;

    const orderCounts =
        ordersResult.status === 'fulfilled' && ordersResult.value?.success
            ? ordersResult.value.data
            : null;

    const actionList = actionResult.status === 'fulfilled' ? actionResult.value : null;
    const actionUnavailable = !actionList || actionList.forbidden || (actionList.warning && actionList.total === 0);

    const visitorStats =
        visitorStatsResult.status === 'fulfilled' ? visitorStatsResult.value : null;

    const totalOrders = typeof orderCounts?.all === 'number' ? orderCounts.all : null;
    const actionOrders = !actionUnavailable && typeof actionList.total === 'number' ? actionList.total : null;

    // ─────────────────────────────────────────────────────────────────
    // STEP 3: تعریف کارت‌ها با داده‌های واقعی یا null
    // درآمد اینجا نیست؛ رقم مالی فقط در گزارش سود فروش است.
    // ─────────────────────────────────────────────────────────────────
    const statsCards = [
        {
            id: 'orders',
            title: 'سفارش‌ها',
            value: formatCount(totalOrders),
            icon: <ShoppingCart size={22} aria-hidden="true" />,
            accentColor: 'var(--color-text-primary)',
            isError: totalOrders === null,
        },
        {
            id: 'action',
            title: 'نیاز به اقدام',
            value: formatCount(actionOrders),
            icon: <ListChecks size={22} aria-hidden="true" />,
            accentColor: 'var(--color-warning)',
            subtitle: 'منتظر ارسال، موجودی برنگشته یا رسیدگی پستی',
            isError: actionOrders === null,
        },
        {
            id: 'users',
            title: 'کاربران ثبت‌نام‌شده',
            value: formatCount(totalUsers),
            icon: <Users size={22} aria-hidden="true" />,
            accentColor: 'var(--color-blue-light)', // آبی برای کاربران
            subtitle: 'کل حساب‌های فعال',
            isError: totalUsers === null,
        },
        {
            id: 'products',
            title: 'محصولات',
            value: formatCount(totalProducts),
            icon: <Package size={22} aria-hidden="true" />,
            accentColor: 'var(--color-error)', // بنفش برای محصولات (تغییر به ارور/قرمز برای تم)
            subtitle: 'موجود در فروشگاه',
            isError: totalProducts === null,
        },
    ];

    return (
        <AdminPage variant="list">
            <AdminPageHeader
                icon={LayoutDashboard}
                title={`خوش آمدید، ${session?.user?.name || 'مدیر'}`}
                subtitle="در اینجا خلاصه‌ای از وضعیت فروشگاه را مشاهده می‌کنید."
            />

            {/* ── بخش عنوان آمار ─────────────────────────────────────── */}
            <section aria-labelledby="stats-heading">
                <h2 id="stats-heading" className={styles.section__title}>
                    آمار کلی سیستم
                </h2>

                {/*
         * گرید ۳ ستونه روی دسکتاپ، ۲ ستونه روی تبلت، ۱ ستونه روی موبایل.
         * تعریف شده در page.module.scss.
         */}
                <div className={styles.stats_grid}>
                    {statsCards.map((card) => (
                        <StatsCard
                            key={card.id}
                            title={card.title}
                            value={card.value}
                            icon={card.icon}
                            accentColor={card.accentColor}
                            subtitle={card.subtitle}
                            isError={card.isError}
                        />
                    ))}
                </div>
            </section>

            {/* ── بخش آمار و ترافیک بازدیدکنندگان سایت ─────────────── */}
            <VisitorAnalyticsSection initialStats={visitorStats} />

            <RecentUpdates />

        </AdminPage>
    );
}
