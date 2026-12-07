import React from 'react';
import styles from './AdminPage.module.scss';

export default function AdminPage({ variant = 'list', className = '', children }) {
    const variantClass = variant === 'form' ? styles['page--form'] : '';
    return (
        <div className={`${styles.page} ${variantClass} ${className}`.trim()}>
            {children}
        </div>
    );
}
