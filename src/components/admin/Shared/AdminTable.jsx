import React from 'react';
import styles from './AdminShared.module.scss';

export function AdminTableContainer({ children, className = '' }) {
    return <div className={`${styles.tableContainer} ${className}`.trim()}>{children}</div>;
}

export function AdminToolbar({ children, className = '' }) {
    return <div className={`${styles.toolbar} ${className}`.trim()}>{children}</div>;
}

export function AdminTable({ headers = [], children, className = '' }) {
    const hasHeaders = Array.isArray(headers) && headers.length > 0;

    return (
        <div className={styles.tableHost}>
            <table className={`${styles.table} ${className}`.trim()}>
                {hasHeaders && (
                    <thead>
                        <tr>
                            {headers.map((header, index) => (
                                <th key={index}>{header}</th>
                            ))}
                        </tr>
                    </thead>
                )}
                {hasHeaders ? (
                    <tbody>
                        {children}
                    </tbody>
                ) : (
                    children
                )}
            </table>
        </div>
    );
}

export function AdminPagination({ currentPage, totalPages, onPageChange }) {
    if (totalPages <= 1) return null;

    const pages = Array.from({ length: totalPages }, (_, i) => i + 1);

    return (
        <div className={styles.pagination}>
            <button
                type="button"
                className={styles.pagination__btn}
                disabled={currentPage === 1}
                onClick={() => onPageChange(currentPage - 1)}
            >
                قبلی
            </button>

            {pages.map((page) => (
                <button
                    key={page}
                    type="button"
                    className={`${styles.pagination__btn} ${currentPage === page ? styles['pagination__btn--active'] : ''}`}
                    onClick={() => onPageChange(page)}
                >
                    {page}
                </button>
            ))}

            <button
                type="button"
                className={styles.pagination__btn}
                disabled={currentPage === totalPages}
                onClick={() => onPageChange(currentPage + 1)}
            >
                بعدی
            </button>
        </div>
    );
}
