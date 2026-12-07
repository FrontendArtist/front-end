import React from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import styles from './AdminShared.module.scss';

const VARIANT_ALIASES = {
    default: 'secondary',
    edit: 'secondary',
    reply: 'secondary',
    delete: 'danger',
    reject: 'danger',
    approve: 'success',
    live: 'success',
};

function renderBtnIcon(icon) {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;
    if (typeof icon === 'function' || (typeof icon === 'object' && '$$typeof' in icon)) {
        const IconComp = icon;
        return <IconComp size={16} aria-hidden="true" />;
    }
    return icon;
}

export default function AdminButton({
    children,
    variant = 'secondary',
    size = 'md',
    icon,
    loading = false,
    onClick,
    type = 'button',
    href,
    disabled = false,
    className = '',
    ...props
}) {
    const resolvedVariant = VARIANT_ALIASES[variant] || variant;
    const variantClass = styles[`btnAction--${resolvedVariant}`] || styles['btnAction--secondary'];
    const sizeClass = size === 'sm' ? styles['btnAction--sm'] : styles['btnAction--md'];
    const isDisabled = disabled || loading;

    const btnClass = `${styles.btnAction} ${sizeClass} ${variantClass} ${isDisabled ? styles['btnAction--disabled'] : ''} ${className}`.trim();

    const content = (
        <>
            {loading ? (
                <Loader2 size={16} className={styles.btnSpinner} aria-hidden="true" />
            ) : (
                renderBtnIcon(icon)
            )}
            {children}
        </>
    );

    if (href && !isDisabled) {
        return (
            <Link href={href} className={btnClass} {...props}>
                {content}
            </Link>
        );
    }

    return (
        <button
            type={type}
            className={btnClass}
            onClick={onClick}
            disabled={isDisabled}
            {...props}
        >
            {content}
        </button>
    );
}
