import React from 'react';
import { ArrowRight } from 'lucide-react';
import AdminButton from './AdminButton';
import styles from './AdminPageHeader.module.scss';

function renderHeaderIcon(icon) {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;
    if (typeof icon === 'function' || (typeof icon === 'object' && '$$typeof' in icon)) {
        const IconComp = icon;
        return <IconComp size={20} aria-hidden="true" />;
    }
    return icon;
}

export default function AdminPageHeader({
    icon,
    title,
    subtitle,
    count,
    backHref,
    backLabel = 'بازگشت',
    actions,
    action,
    className = '',
}) {
    const resolvedActions = actions ?? action;

    return (
        <header className={`${styles.header} ${className}`.trim()}>
            <div className={styles.start}>
                {icon && <div className={styles.iconBox}>{renderHeaderIcon(icon)}</div>}
                <div className={styles.titles}>
                    <div className={styles.titleRow}>
                        <h1 className={styles.title}>{title}</h1>
                        {count !== undefined && count !== null && (
                            <span className={styles.count}>{count}</span>
                        )}
                    </div>
                    {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
                </div>
            </div>

            {(resolvedActions || backHref) && (
                <div className={styles.actions}>
                    {resolvedActions}
                    {backHref && (
                        <AdminButton variant="ghost" size="sm" href={backHref} icon={ArrowRight}>
                            {backLabel}
                        </AdminButton>
                    )}
                </div>
            )}
        </header>
    );
}
