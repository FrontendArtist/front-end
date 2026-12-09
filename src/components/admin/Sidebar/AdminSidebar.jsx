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

import { useState, useEffect } from 'react';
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
    TrendingUp,       // Sales profit reports icon
} from 'lucide-react';
import { signOut } from 'next-auth/react';
import { useCartStore } from '@/store/useCartStore';
import { usePermissions } from '@/context/PermissionsContext';
import { ROUTE_PERMISSIONS } from '@/config/adminPermissions';

import styles from './AdminSidebar.module.scss';

/**
 * Navigation link definitions.
 * Each entry maps to an admin route and carries a display label + Lucide icon.
 * Adding a new section only requires adding an item here – no JSX changes needed.
 *
 * `children` زیرمنوی همان بخش است و هر فرزند مثل آیتم اصلی با ROUTE_PERMISSIONS فیلتر می‌شود.
 * ثبت دستی سفارش آیتم منو ندارد و از دکمهٔ سرصفحهٔ سفارش‌ها باز می‌شود (ADMIN-ORDERS-REDESIGN).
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
            { href: '/admin/orders/settlements', label: 'تسویه مالی', icon: Scale },
            { href: '/admin/reports/sales-profit', label: 'گزارش سود فروش', icon: TrendingUp },
            { href: '/admin/gateway-reviews', label: 'رسیدگی پرداخت‌ها', icon: ShieldAlert },
            { href: '/admin/orders/legacy', label: 'سفارش‌های قدیمی', icon: History },
        ],
    },
    { href: '/admin/users', label: 'کاربران', icon: Users },
    { href: '/admin/noor-withdrawals', label: 'خروج نور', icon: Banknote },
    { href: '/admin/products', label: 'محصولات', icon: Package },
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
    const isMenuRouteActive = (link) =>
        pathname.startsWith(link.href) ||
        Boolean(link.children?.some((child) => pathname.startsWith(child.href)));

    const [openMenus, setOpenMenus] = useState(() => {
        const initial = {};
        NAV_LINKS.forEach((link) => {
            if (link.children?.length && isMenuRouteActive(link)) {
                initial[link.href] = true;
            }
        });
        return initial;
    });

    useEffect(() => {
        setOpenMenus((prev) => {
            const next = {};
            NAV_LINKS.forEach((link) => {
                if (link.children?.length && isMenuRouteActive(link)) {
                    next[link.href] = true;
                }
            });
            const prevKeys = Object.keys(prev).filter((k) => prev[k]);
            const nextKeys = Object.keys(next);
            if (prevKeys.length === nextKeys.length && nextKeys.every((k) => prev[k])) {
                return prev;
            }
            return next;
        });
    }, [pathname]);

    /**
     * Determines whether a given href matches the current pathname.
     */
    const isActive = (href) => {
        if (href === '/admin') return pathname === '/admin';
        // ثبت دستی زیر همان «سفارش‌ها» فعال می‌شود؛ زیرمسیرهای دارای آیتم منو جدا فعال می‌شوند
        if (href === '/admin/orders') return pathname === '/admin/orders' || pathname.startsWith('/admin/orders/new');
        return pathname.startsWith(href);
    };

    // فیلتر کردن هوشمند آیتم‌های منو بر اساس دسترسی‌های کاربر و حالت مالی
    const isAllowed = (href) => {
        const required = ROUTE_PERMISSIONS[href];
        if (!required || required.length === 0) return true;
        return hasAllPermissions(required);
    };
    const visibleNavLinks = NAV_LINKS
        .map((link) => ({
            ...link,
            children: (link.children || []).filter(({ href }) =>
                financialOnly ? href === '/admin/gateway-reviews' : isAllowed(href)
            ),
        }))
        .filter(({ href, children }) =>
            financialOnly ? href === '/admin/gateway-reviews' || children.length > 0 : isAllowed(href)
        );

    const displayRole = roles && roles.length > 0
        ? roles.join(', ')
        : (typeof user?.role === 'string' ? user.role : user?.role?.name || user?.role?.type || 'مدیر سیستم');

    return (
        <aside className={styles.sidebar}>

            {/* ── Brand / Logo Area ──────────────────────────────────────────── */}
            <div className={styles.sidebar__brand}>
                <span className={styles.sidebar__brand_icon}>
                    <Settings size={20} aria-hidden="true" />
                </span>
                <span className={styles.sidebar__brand_title}>پنل ادمین</span>
            </div>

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
                    {visibleNavLinks.map(({ href, label, icon: Icon, children }) => {
                        const hasChildren = children.length > 0;
                        const isOpen = hasChildren && Boolean(openMenus[href]);

                        return (
                            <li key={href} className={styles.sidebar__nav_item}>
                                <Link
                                    href={href}
                                    className={`${styles.sidebar__nav_link} ${isActive(href) ? styles['sidebar__nav_link--active'] : ''
                                        }`}
                                    aria-current={isActive(href) ? 'page' : undefined}
                                    aria-expanded={hasChildren ? isOpen : undefined}
                                    onClick={
                                        hasChildren
                                            ? () =>
                                                setOpenMenus((prev) => ({
                                                    ...prev,
                                                    [href]: pathname === href ? !prev[href] : true,
                                                }))
                                            : undefined
                                    }
                                >
                                    <Icon className={styles.sidebar__nav_icon} size={20} />
                                    <span className={styles.sidebar__nav_label}>{label}</span>
                                    {hasChildren && (
                                        <ChevronDown
                                            size={16}
                                            className={`${styles.sidebar__nav_chevron} ${isOpen ? styles['sidebar__nav_chevron--open'] : ''}`}
                                        />
                                    )}
                                </Link>
                                {isOpen && (
                                    <ul className={styles.sidebar__subnav} aria-label={`زیرمنوی ${label}`}>
                                        {children.map(({ href: childHref, label: childLabel, icon: ChildIcon }) => (
                                            <li key={childHref}>
                                                <Link
                                                    href={childHref}
                                                    className={`${styles.sidebar__subnav_link} ${isActive(childHref) ? styles['sidebar__subnav_link--active'] : ''}`}
                                                    aria-current={isActive(childHref) ? 'page' : undefined}
                                                    title={childLabel}
                                                >
                                                    <ChildIcon className={styles.sidebar__nav_icon} size={16} />
                                                    <span className={styles.sidebar__nav_label}>{childLabel}</span>
                                                </Link>
                                            </li>
                                        ))}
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
