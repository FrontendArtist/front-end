'use client';

/**
 * @file src/components/admin/Shared/AdminDrawer.jsx
 * @description کشوی استاندارد پنل ادمین (الگوبرداری‌شده از OrderDrawer و منطبق با ADMIN_UI_GUIDE)
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, RefreshCw, AlertTriangle, User, Inbox } from 'lucide-react';
import styles from './AdminDrawer.module.scss';

export function AdminDrawerIconButton({
    icon: Icon,
    label,
    title,
    onClick,
    spinning = false,
    disabled = false,
    className = '',
    ...props
}) {
    return (
        <button
            type="button"
            className={`${styles.iconBtn} ${className}`.trim()}
            title={title || label}
            aria-label={label}
            onClick={onClick}
            disabled={disabled}
            {...props}
        >
            {Icon && <Icon size={16} className={spinning ? styles.spin : undefined} aria-hidden="true" />}
        </button>
    );
}

export function AdminDrawerActionButton({
    icon: Icon,
    label,
    title,
    onClick,
    disabled = false,
    className = '',
    children,
    ...props
}) {
    return (
        <button
            type="button"
            className={`${styles.actionPillBtn} ${className}`.trim()}
            title={title || label}
            aria-label={label}
            onClick={onClick}
            disabled={disabled}
            {...props}
        >
            {Icon && <Icon size={14} aria-hidden="true" />}
            {children || (label && <span>{label}</span>)}
        </button>
    );
}

export function AdminDrawerCard({
    title,
    icon: Icon,
    actions,
    children,
    className = '',
    ariaLabel,
    ...props
}) {
    const hasHeader = Boolean(title || actions);
    return (
        <section
            className={`${styles.card} ${className}`.trim()}
            aria-label={ariaLabel || (typeof title === 'string' ? title : undefined)}
            {...props}
        >
            {hasHeader && (
                actions ? (
                    <div className={styles.card__header}>
                        {title && (
                            <h3 className={`${styles.card__title} ${styles['card__title--inHeader']}`}>
                                {Icon && <Icon size={15} aria-hidden="true" />}
                                <span>{title}</span>
                            </h3>
                        )}
                        <div>{actions}</div>
                    </div>
                ) : (
                    <h3 className={styles.card__title}>
                        {Icon && <Icon size={15} aria-hidden="true" />}
                        <span>{title}</span>
                    </h3>
                )
            )}
            {children}
        </section>
    );
}

export function AdminDrawerFields({ children, className = '' }) {
    return <dl className={`${styles.fields} ${className}`.trim()}>{children}</dl>;
}

export function AdminDrawerField({ label, children, ltr = false, fullWidth = false }) {
    return (
        <div className={`${styles.field} ${fullWidth ? styles['field--full'] : ''}`.trim()}>
            <dt>{label}</dt>
            <dd dir={ltr ? 'ltr' : undefined}>{children}</dd>
        </div>
    );
}

export function AdminDrawerProfile({
    icon: Icon = User,
    name,
    subtitle,
    ltrSubtitle = true,
    trailing,
    ariaLabel,
}) {
    return (
        <AdminDrawerCard ariaLabel={ariaLabel}>
            <div className={styles.profile}>
                <span className={styles.profile__avatar} aria-hidden="true">
                    <Icon size={18} />
                </span>
                <div className={styles.profile__info}>
                    <strong>{name}</strong>
                    {subtitle && (
                        <span
                            className={`${styles.profile__sub} ${ltrSubtitle ? styles['profile__sub--ltr'] : ''}`.trim()}
                            dir={ltrSubtitle ? 'ltr' : undefined}
                        >
                            {subtitle}
                        </span>
                    )}
                </div>
                {trailing && <div className={styles.profile__trailing}>{trailing}</div>}
            </div>
        </AdminDrawerCard>
    );
}

export function AdminDrawerAlert({
    variant = 'warning',
    icon: Icon = AlertTriangle,
    children,
    role = 'alert',
}) {
    const variantClass = variant === 'error'
        ? styles['alertBanner--error']
        : variant === 'info'
            ? styles['alertBanner--info']
            : '';

    return (
        <div className={`${styles.alertBanner} ${variantClass}`.trim()} role={role}>
            <Icon size={16} aria-hidden="true" />
            <div className={styles.alertBanner__content}>{children}</div>
        </div>
    );
}

export function AdminDrawerEmpty({ icon: Icon = Inbox, message }) {
    return (
        <div className={styles.emptyState}>
            <Icon size={24} aria-hidden="true" />
            <span>{message}</span>
        </div>
    );
}

export function AdminDrawerSkeleton({ label = 'در حال دریافت اطلاعات' }) {
    return (
        <div className={styles.skeleton} aria-busy="true" aria-label={label}>
            <span />
            <span />
            <span className={styles['skeleton--short']} />
            <span />
        </div>
    );
}

export function AdminDrawerError({ message, onRetry, retryLabel = 'تلاش مجدد' }) {
    return (
        <div className={styles.errorBox} role="alert">
            <AlertTriangle size={20} aria-hidden="true" />
            <p>{message}</p>
            {onRetry && (
                <button type="button" className={styles.retryBtn} onClick={onRetry}>
                    {retryLabel}
                </button>
            )}
        </div>
    );
}

export default function AdminDrawer({
    isOpen = true,
    onClose,
    eyebrow,
    title,
    titleDir,
    titleClassName = '',
    actions,
    onRefresh,
    refreshing = false,
    refreshTitle = 'دریافت دوباره از سرور',
    closeLabel = 'بستن جزئیات',
    badges = [],
    tabs = [],
    activeTab,
    onTabChange,
    tabsAriaLabel = 'بخش‌های جزئیات',
    loading = false,
    loadingLabel = 'در حال دریافت اطلاعات',
    error = null,
    onRetry,
    retryLabel = 'تلاش مجدد',
    children,
}) {
    const [mounted, setMounted] = useState(false);
    const closeRef = useRef(null);
    const drawerRef = useRef(null);
    const titleId = useId();

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!isOpen || !mounted) return undefined;

        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            const dialogs = document.querySelectorAll('[role="dialog"]');
            if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== drawerRef.current) {
                return;
            }
            onClose?.();
        };

        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        closeRef.current?.focus();

        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = prev;
        };
    }, [isOpen, mounted, onClose]);

    if (!isOpen || !mounted || typeof document === 'undefined') return null;

    const visibleBadges = (badges || []).filter(Boolean);
    const hasTabs = Array.isArray(tabs) && tabs.length > 0;

    return createPortal(
        <div
            className={styles.backdrop}
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) onClose?.();
            }}
        >
            <aside
                ref={drawerRef}
                className={styles.drawer}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
            >
                <header className={`${styles.header} ${!hasTabs ? styles['header--noTabs'] : ''}`.trim()}>
                    <div className={styles.header__top}>
                        <div className={styles.header__titles}>
                            {eyebrow && <span className={styles.header__eyebrow}>{eyebrow}</span>}
                            <h2
                                id={titleId}
                                className={`${styles.header__title} ${titleClassName}`.trim()}
                                dir={titleDir}
                            >
                                {title}
                            </h2>
                        </div>
                        <div className={styles.header__actions}>
                            {actions}
                            {onRefresh && (
                                <AdminDrawerIconButton
                                    icon={RefreshCw}
                                    label="تازه‌سازی"
                                    title={refreshTitle}
                                    onClick={onRefresh}
                                    disabled={refreshing}
                                    spinning={refreshing}
                                />
                            )}
                            <button
                                type="button"
                                ref={closeRef}
                                className={`${styles.iconBtn} ${styles['iconBtn--close']}`}
                                onClick={onClose}
                                aria-label={closeLabel}
                            >
                                <X size={18} aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    {visibleBadges.length > 0 && (
                        <div className={styles.header__badges}>
                            {visibleBadges.map((item) => (
                                <span
                                    key={item.key || item.label}
                                    className={`${styles.statusItem} ${styles[`statusItem--${item.variant}`] || ''}`.trim()}
                                    title={item.tooltip || item.label}
                                >
                                    <span className={styles.statusItem__dot} aria-hidden="true" />
                                    <span>{item.label}</span>
                                </span>
                            ))}
                        </div>
                    )}

                    {hasTabs && (
                        <nav className={styles.tabs} role="tablist" aria-label={tabsAriaLabel}>
                            {tabs.map(({ key, label, icon: Icon, count, formattedCount }) => {
                                const isActive = activeTab === key;
                                const displayCount = formattedCount ?? (count > 0 ? Number(count).toLocaleString('fa-IR') : null);
                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActive}
                                        className={`${styles.tab} ${isActive ? styles['tab--active'] : ''}`.trim()}
                                        onClick={() => onTabChange?.(key)}
                                    >
                                        {Icon && <Icon size={15} aria-hidden="true" />}
                                        <span>{label}</span>
                                        {displayCount && <span className={styles.tab__count}>{displayCount}</span>}
                                    </button>
                                );
                            })}
                        </nav>
                    )}
                </header>

                <div className={styles.body} role="tabpanel">
                    {loading && <AdminDrawerSkeleton label={loadingLabel} />}

                    {!loading && error && (
                        <AdminDrawerError
                            message={error}
                            onRetry={onRetry}
                            retryLabel={retryLabel}
                        />
                    )}

                    {!loading && !error && children}
                </div>
            </aside>
        </div>,
        document.body
    );
}
