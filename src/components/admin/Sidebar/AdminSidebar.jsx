'use client';

/**
 * @file src/components/admin/Sidebar/AdminSidebar.jsx
 * @description Admin Dashboard Sidebar – Client Component
 *
 * 🎯 Why Client Component?
 * This component uses usePathname() from 'next/navigation', which is a React Hook
 * and therefore requires client-side rendering. Server Components cannot use hooks.
 *
 * 🧩 Features:
 *   - Active link highlighting based on the current URL pathname
 *   - Smooth hover & active state transitions
 *   - Lucide icons for a clean, modern icon set
 *   - User profile mini-card at the top of the sidebar
 *   - Responsive: collapses to icon-only on tablet/mobile
 */

import { useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import {
    LayoutDashboard,  // Dashboard overview icon
    Settings,         // Brand icon
    ShoppingCart,     // Orders icon
    Scale,            // Settlements & archive icon
    History,          // Legacy (Strapi) orders icon
    ChevronDown,      // Submenu toggle indicator
    Users,            // Users management icon
    Package,          // Products icon
    FolderTree,       // Categories icon
    FileText,         // Articles icon
    BookOpen,         // Courses icon
    LogOut,           // Sign out icon
    UserCircle,       // Profile avatar fallback icon
    Mail,             // Contact messages icon
    MessageSquare,    // Comments icon
    Ticket,           // Discount coupons icon
    Megaphone,        // Announcement top banner icon
    ShieldAlert,      // Gateway reviews icon
    Compass,          // Salek guide mascot icon
    Banknote,         // Noor withdrawals icon
    Landmark,         // Finance section icon
    TrendingUp,       // Sales profit reports icon
    ArrowUpDown,      // Product sorting icon
    Truck,            // Shipping management icon
} from 'lucide-react';
import { signOut } from 'next-auth/react';
import { useCartStore } from '@/store/useCartStore';
import { usePermissions } from '@/context/PermissionsContext';
import { ROUTE_PERMISSIONS } from '@/config/adminPermissions';
import { ADMIN_BADGES_REFRESH_EVENT } from '@/lib/admin/adminBadgeEvents';

import styles from './AdminSidebar.module.scss';

const BADGE_POLL_INTERVAL_MS = 60_000;
const faNumberFormat = new Intl.NumberFormat('fa-IR');

function formatBadgeCount(count) {
    if (!count || count <= 0) return null;
    if (count > 99) return '۹۹+';
    return faNumberFormat.format(count);
}

function matchesPath(pathname, href) {
    return pathname === href || pathname.startsWith(`${href}/`);
}

function isSectionOpen(pathname, link) {
    const children = link.children || [];
    if (link.href === '/admin/orders') {
        return pathname === '/admin/orders'
            || pathname.startsWith('/admin/orders/new')
            || children.some((child) => matchesPath(pathname, child.href));
    }
    return matchesPath(pathname, link.href)
        || children.some((child) => matchesPath(pathname, child.href));
}

/**
 * Navigation link definitions.
 * Each entry maps to an admin route and carries a display label + Lucide icon.
 * Adding a new section only requires adding an item here – no JSX changes needed.
 *
 * `children` زیرمنوی همان بخش است و هر فرزند مثل آیتم اصلی با ROUTE_PERMISSIONS فیلتر می‌شود.
 * ثبت دستی سفارش آیتم منو ندارد و از دکمهٔ سرصفحهٔ سفارش‌ها باز می‌شود (ADMIN-ORDERS-REDESIGN).
 * «مالی» گروه حسابداری است. کلیک روی عنوان، گزارش سود فروش را باز می‌کند؛
 * اگر آن صفحه مجاز نباشد، اولین زیرآیتم مجاز باز می‌شود. آدرس صفحه‌ها عوض نمی‌شود.
 *
 * @type {{ href: string, label: string, icon: React.ComponentType,
 *   children?: { href: string, label: string, icon: React.ComponentType }[] }[]}
 */
const NAV_LINKS = [
    { href: '/admin', label: 'داشبورد', icon: LayoutDashboard },
    {
        href: '/admin/orders',
        label: 'سفارش‌ها',
        icon: ShoppingCart,
        children: [
            { href: '/admin/orders/legacy', label: 'سفارش‌های قدیمی', icon: History },
            { href: '/admin/gateway-reviews', label: 'رسیدگی پرداخت‌ها', icon: ShieldAlert },
        ],
    },
    {
        href: '/admin/reports/sales-profit',
        label: 'مالی',
        icon: Landmark,
        children: [
            { href: '/admin/reports/sales-profit', label: 'گزارش سود فروش', icon: TrendingUp },
            { href: '/admin/orders/settlements', label: 'تسویه مالی', icon: Scale },
            { href: '/admin/noor-withdrawals', label: 'خروج نور', icon: Banknote },
        ],
    },
    { href: '/admin/users', label: 'کاربران', icon: Users },
    {
        href: '/admin/products',
        label: 'محصولات',
        icon: Package,
        children: [
            { href: '/admin/products/sort', label: 'چیدمان محصولات', icon: ArrowUpDown },
            { href: '/admin/categories', label: 'دسته‌بندی‌ها', icon: FolderTree },
        ],
    },
    { href: '/admin/shipping', label: 'مدیریت ارسال', icon: Truck },
    { href: '/admin/articles', label: 'مقالات', icon: FileText },
    { href: '/admin/courses', label: 'دوره‌ها', icon: BookOpen },
    { href: '/admin/contact-messages', label: 'پیام ها', icon: Mail },
    { href: '/admin/comments', label: 'نظرات', icon: MessageSquare },
    { href: '/admin/coupons', label: 'کد تخفیف', icon: Ticket },
    { href: '/admin/top-banner', label: 'نوار اعلان', icon: Megaphone },
    { href: '/admin/salek-guide', label: 'راهنمای سالک', icon: Compass },
];

/**
 * AdminSidebar Component
 *
 * @param {{ user: { name?: string, email?: string, image?: string, role?: any } }} props
 *   - `user` is forwarded from the server-side session in layout.jsx.
 */
export default function AdminSidebar({ user, financialOnly = false }) {
    /*
     * usePathname() returns the current URL's path (e.g. '/admin/orders').
     * We use this to determine which nav link should be styled as "active".
     *
     * Note: usePathname() re-renders this component on every client-side
     * navigation, so active states update instantly without a page reload.
     */
    const pathname = usePathname();
    const { hasAllPermissions, roles } = usePermissions();
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const [badgeCounts, setBadgeCounts] = useState({});

    const fetchBadgeCounts = useCallback(async () => {
        if (typeof fetch !== 'function') return;
        try {
            const res = await fetch('/api/admin/sidebar-badges', { cache: 'no-store' });
            if (!res?.ok) return;
            const json = await res.json().catch(() => null);
            if (json?.counts && typeof json.counts === 'object') {
                setBadgeCounts(json.counts);
            }
        } catch {
            // خطای دریافت نشانگر نباید عملکرد سایدبار را مختل کند
        }
    }, []);

    useEffect(() => {
        fetchBadgeCounts();
    }, [fetchBadgeCounts, pathname]);

    useEffect(() => {
        const handleRefresh = () => {
            fetchBadgeCounts();
        };
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') {
                fetchBadgeCounts();
            }
        };

        window.addEventListener(ADMIN_BADGES_REFRESH_EVENT, handleRefresh);
        document.addEventListener('visibilitychange', handleVisibility);
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') {
                fetchBadgeCounts();
            }
        }, BADGE_POLL_INTERVAL_MS);

        return () => {
            window.removeEventListener(ADMIN_BADGES_REFRESH_EVENT, handleRefresh);
            document.removeEventListener('visibilitychange', handleVisibility);
            window.clearInterval(timer);
        };
    }, [fetchBadgeCounts]);

    const [openMenus, setOpenMenus] = useState(() => {
        const initial = {};
        NAV_LINKS.forEach((link) => {
            if (link.children?.length && isSectionOpen(pathname, link)) {
                initial[link.href] = true;
            }
        });
        return initial;
    });

    useEffect(() => {
        // بخش مسیر فعلی باز می‌شود، ولی زیرمنوی دیگری که کاربر باز کرده بسته نمی‌شود.
        setOpenMenus((prev) => {
            let changed = false;
            const next = { ...prev };
            NAV_LINKS.forEach((link) => {
                if (link.children?.length && isSectionOpen(pathname, link) && !next[link.href]) {
                    next[link.href] = true;
                    changed = true;
                }
            });
            return changed ? next : prev;
        });
    }, [pathname]);

    /**
     * Determines whether a given href matches the current pathname.
     */
    const isActive = (href) => {
        if (href === '/admin') return pathname === '/admin';
        // ثبت دستی زیر همان «سفارش‌ها» فعال می‌شود؛ زیرمسیرهای دارای آیتم منو جدا فعال می‌شوند
        if (href === '/admin/orders') return pathname === '/admin/orders' || pathname.startsWith('/admin/orders/new');
        if (href === '/admin/products') {
            return pathname === '/admin/products'
                || pathname.startsWith('/admin/products/new')
                || (pathname.startsWith('/admin/products/') && !pathname.startsWith('/admin/products/sort'));
        }
        return pathname.startsWith(href);
    };

    // فیلتر کردن هوشمند آیتم‌های منو بر اساس دسترسی‌های کاربر و حالت مالی
    const isAllowed = (href) => {
        const required = ROUTE_PERMISSIONS[href];
        if (!required || required.length === 0) return true;
        return hasAllPermissions(required);
    };
    const visibleNavLinks = NAV_LINKS
        .map((link) => {
            const children = (link.children || []).filter(({ href }) =>
                financialOnly ? href === '/admin/gateway-reviews' : isAllowed(href)
            );
            const landingIsChild = (link.children || []).some((child) => child.href === link.href);
            const canLand = isAllowed(link.href) && (
                !landingIsChild || children.some((child) => child.href === link.href)
            );
            return {
                ...link,
                menuKey: link.href,
                href: canLand ? link.href : (children[0]?.href ?? link.href),
                children,
            };
        })
        .filter((link) => (
            financialOnly
                ? link.menuKey === '/admin/gateway-reviews' || link.children.length > 0
                : isAllowed(link.menuKey) || link.children.length > 0
        ));

    const displayRole = roles && roles.length > 0
        ? roles.join(', ')
        : (typeof user?.role === 'string' ? user.role : user?.role?.name || user?.role?.type || 'مدیر سیستم');

    return (
        <aside
            className={`${styles.sidebar} ${isMobileOpen ? styles['sidebar--open'] : ''}`}
        >

            {/* ── Brand / Logo Area (also acts as fixed toggle button on mobile) ── */}
            <button
                type="button"
                className={styles.sidebar__brand}
                onClick={() => setIsMobileOpen((prev) => !prev)}
                aria-expanded={isMobileOpen}
                aria-label={isMobileOpen ? 'بستن منوی ادمین' : 'باز کردن منوی ادمین'}
            >
                <span className={styles.sidebar__brand_icon}>
                    <Settings size={20} aria-hidden="true" />
                </span>
                <span className={styles.sidebar__brand_title}>پنل ادمین</span>
            </button>

            {/* ── User Profile Mini-Card ─────────────────────────────────────── */}
            <div className={styles.sidebar__profile}>
                {user?.image ? (
                    <img
                        src={user.image}
                        alt={user.name || 'Admin'}
                        className={styles.sidebar__avatar}
                    />
                ) : (
                    <UserCircle className={styles.sidebar__avatar_icon} size={40} />
                )}
                <div className={styles.sidebar__profile_info}>
                    <span className={styles.sidebar__profile_name}>
                        {user?.name || 'مدیر سیستم'}
                    </span>
                    <span className={styles.sidebar__profile_role}>{displayRole}</span>
                </div>
            </div>

            {/* ── Navigation Links ───────────────────────────────────────────── */}
            <nav className={styles.sidebar__nav} aria-label="Admin Navigation">
                <ul className={styles.sidebar__nav_list}>
                    {visibleNavLinks.map(({ href, menuKey, label, icon: Icon, children }) => {
                        const hasChildren = children.length > 0;
                        const isOpen = hasChildren && Boolean(openMenus[menuKey]);
                        const parentCurrent = isActive(menuKey);
                        const ownCount = Number(badgeCounts[menuKey]) || 0;
                        const childrenCount = hasChildren
                            ? children.reduce((sum, child) => sum + (Number(badgeCounts[child.href]) || 0), 0)
                            : 0;
                        const parentBadgeText = formatBadgeCount(isOpen ? ownCount : ownCount + childrenCount);

                        return (
                            <li key={menuKey} className={styles.sidebar__nav_item}>
                                <Link
                                    href={href}
                                    className={`${styles.sidebar__nav_link} ${parentCurrent ? styles['sidebar__nav_link--active'] : ''
                                        }`}
                                    aria-current={parentCurrent ? 'page' : undefined}
                                    aria-expanded={hasChildren ? isOpen : undefined}
                                    onClick={
                                        hasChildren
                                            ? () =>
                                                setOpenMenus((prev) => ({
                                                    ...prev,
                                                    [menuKey]: pathname === href ? !prev[menuKey] : true,
                                                }))
                                            : undefined
                                    }
                                >
                                    <Icon className={styles.sidebar__nav_icon} size={20} />
                                    <span className={styles.sidebar__nav_label}>{label}</span>
                                    {parentBadgeText && (
                                        <span
                                            className={styles.sidebar__nav_badge}
                                            aria-label={`${parentBadgeText} مورد نیاز به بررسی`}
                                        >
                                            {parentBadgeText}
                                        </span>
                                    )}
                                    {hasChildren && (
                                        <ChevronDown
                                            size={16}
                                            className={`${styles.sidebar__nav_chevron} ${isOpen ? styles['sidebar__nav_chevron--open'] : ''}`}
                                        />
                                    )}
                                </Link>
                                {isOpen && (
                                    <ul className={styles.sidebar__subnav} aria-label={`زیرمنوی ${label}`}>
                                        {children.map(({ href: childHref, label: childLabel, icon: ChildIcon }) => {
                                            const childBadgeText = formatBadgeCount(Number(badgeCounts[childHref]) || 0);
                                            return (
                                                <li key={childHref}>
                                                    <Link
                                                        href={childHref}
                                                        className={`${styles.sidebar__subnav_link} ${isActive(childHref) ? styles['sidebar__subnav_link--active'] : ''}`}
                                                        aria-current={isActive(childHref) ? 'page' : undefined}
                                                        title={childLabel}
                                                    >
                                                        <ChildIcon className={styles.sidebar__nav_icon} size={16} />
                                                        <span className={styles.sidebar__nav_label}>{childLabel}</span>
                                                        {childBadgeText && (
                                                            <span
                                                                className={`${styles.sidebar__nav_badge} ${styles['sidebar__nav_badge--sub']}`}
                                                                aria-label={`${childBadgeText} مورد نیاز به بررسی`}
                                                            >
                                                                {childBadgeText}
                                                            </span>
                                                        )}
                                                    </Link>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </nav>

            {/* ── Sign Out Button ────────────────────────────────────────────── */}
            <div className={styles.sidebar__footer}>
                <button
                    className={styles.sidebar__signout}
                    onClick={() => {
                        useCartStore.getState().clearCart();
                        signOut({ callbackUrl: '/' });
                    }}
                    aria-label="خروج از حساب"
                >
                    <LogOut size={18} />
                    <span>خروج</span>
                </button>
            </div>

        </aside>
    );
}
