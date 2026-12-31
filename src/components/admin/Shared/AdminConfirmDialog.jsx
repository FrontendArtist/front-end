'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import AdminModal from './AdminModal';
import AdminButton from './AdminButton';
import styles from './AdminModal.module.scss';

export default function AdminConfirmDialog({
    isOpen,
    onClose,
    onConfirm,
    title = 'تأیید عملیات',
    message,
    confirmLabel = 'تأیید',
    cancelLabel = 'انصراف',
    variant = 'danger',
    loading = false,
    children = null,
}) {
    return (
        <AdminModal
            isOpen={isOpen}
            onClose={onClose}
            title={title}
            icon={AlertTriangle}
            size="sm"
            closeOnOverlay={!loading}
            footer={
                <>
                    <AdminButton
                        variant="secondary"
                        onClick={onClose}
                        disabled={loading}
                    >
                        {cancelLabel}
                    </AdminButton>
                    <AdminButton
                        variant={variant}
                        onClick={onConfirm}
                        loading={loading}
                    >
                        {confirmLabel}
                    </AdminButton>
                </>
            }
        >
            {message && <p className={styles.confirmMessage}>{message}</p>}
            {children}
        </AdminModal>
    );
}
