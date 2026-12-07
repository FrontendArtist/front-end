import React from 'react';
import styles from './AdminCard.module.scss';

function renderCardIcon(icon) {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;
    if (typeof icon === 'function' || (typeof icon === 'object' && '$$typeof' in icon)) {
        const IconComp = icon;
        return <IconComp size={18} aria-hidden="true" />;
    }
    return icon;
}

export default function AdminCard({
    title,
    subtitle,
    icon,
    actions,
    children,
    className = '',
}) {
    const hasHeader = Boolean(title || subtitle || icon || actions);

    return (
        <section className={`${styles.card} ${className}`.trim()}>
            {hasHeader && (
                <div className={styles.header}>
                    <div className={styles.titleGroup}>
                        {icon && <span className={styles.icon}>{renderCardIcon(icon)}</span>}
                        <div className={styles.titles}>
                            {title && <h3 className={styles.title}>{title}</h3>}
                            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
                        </div>
                    </div>
                    {actions && <div className={styles.actions}>{actions}</div>}
                </div>
            )}
            {children}
        </section>
    );
}
