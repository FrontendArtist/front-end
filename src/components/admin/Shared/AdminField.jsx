import React from 'react';
import styles from './AdminField.module.scss';

export function AdminField({
    label,
    htmlFor,
    required = false,
    hint,
    error,
    children,
    className = '',
}) {
    return (
        <div className={`${styles.field} ${className}`.trim()}>
            {label && (
                <label htmlFor={htmlFor} className={styles.label}>
                    <span>{label}</span>
                    {required && <span className={styles.required} aria-hidden="true">*</span>}
                </label>
            )}
            {children}
            {error ? (
                <p className={styles.error} role="alert">{error}</p>
            ) : hint ? (
                <p className={styles.hint}>{hint}</p>
            ) : null}
        </div>
    );
}

export const AdminInput = React.forwardRef(function AdminInput(
    { hasError = false, className = '', type = 'text', ...props },
    ref
) {
    return (
        <input
            ref={ref}
            type={type}
            aria-invalid={hasError || undefined}
            className={`${styles.control} ${styles.input} ${hasError ? styles['control--error'] : ''} ${className}`.trim()}
            {...props}
        />
    );
});

export const AdminTextarea = React.forwardRef(function AdminTextarea(
    { hasError = false, className = '', rows = 4, ...props },
    ref
) {
    return (
        <textarea
            ref={ref}
            rows={rows}
            aria-invalid={hasError || undefined}
            className={`${styles.control} ${styles.textarea} ${hasError ? styles['control--error'] : ''} ${className}`.trim()}
            {...props}
        />
    );
});

export default AdminField;
