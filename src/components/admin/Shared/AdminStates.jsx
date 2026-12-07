import React from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import AdminButton from './AdminButton';
import styles from './AdminStates.module.scss';

function renderEmptyIcon(IconComp) {
    if (!IconComp) return <Inbox size={32} className={styles.emptyIcon} aria-hidden="true" />;
    if (React.isValidElement(IconComp)) return IconComp;
    return <IconComp size={32} className={styles.emptyIcon} aria-hidden="true" />;
}

export function AdminErrorState({
    title,
    message = 'خطا در دریافت اطلاعات. لطفاً دوباره تلاش کنید.',
    onRetry,
    retryLabel = 'تلاش دوباره',
    className = '',
}) {
    return (
        <div className={`${styles.errorBox} ${className}`.trim()} role="alert">
            <div className={styles.errorContent}>
                <AlertTriangle size={20} className={styles.errorIcon} aria-hidden="true" />
                <div className={styles.errorText}>
                    {title && <p className={styles.errorTitle}>{title}</p>}
                    <p className={styles.errorMessage}>{message}</p>
                </div>
            </div>
            {onRetry && (
                <AdminButton variant="danger" size="sm" onClick={onRetry}>
                    {retryLabel}
                </AdminButton>
            )}
        </div>
    );
}

export function AdminEmptyState({
    icon = Inbox,
    title = 'موردی یافت نشد',
    description,
    action,
    className = '',
}) {
    return (
        <div className={`${styles.emptyBox} ${className}`.trim()}>
            {renderEmptyIcon(icon)}
            {title && <h3 className={styles.emptyTitle}>{title}</h3>}
            {description && <p className={styles.emptyDescription}>{description}</p>}
            {action && <div className={styles.emptyAction}>{action}</div>}
        </div>
    );
}

export function AdminSkeleton({
    variant = 'rows',
    count = 4,
    className = '',
}) {
    const isCards = variant === 'cards';
    const items = Array.from({ length: count }, (_, i) => i);

    return (
        <div
            className={`${styles.skeletonList} ${isCards ? styles['skeletonList--cards'] : ''} ${className}`.trim()}
            aria-busy="true"
            aria-label="در حال بارگذاری"
        >
            {items.map((idx) => (
                <div
                    key={idx}
                    className={`${styles.skeletonItem} ${isCards ? styles['skeletonItem--card'] : ''}`.trim()}
                />
            ))}
        </div>
    );
}
