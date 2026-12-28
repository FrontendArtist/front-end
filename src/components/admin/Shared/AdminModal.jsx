'use client';

import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import styles from './AdminModal.module.scss';

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'textarea:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

function renderModalIcon(icon) {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;
    if (typeof icon === 'function' || (typeof icon === 'object' && '$$typeof' in icon)) {
        const IconComp = icon;
        return <IconComp size={18} aria-hidden="true" />;
    }
    return icon;
}

export default function AdminModal({
    isOpen,
    onClose,
    title,
    icon,
    size = 'md',
    footer,
    children,
    closeOnOverlay = true,
    className = '',
}) {
    const titleId = useId();
    const modalRef = useRef(null);
    const previousFocusRef = useRef(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!isOpen) return;

        previousFocusRef.current = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const panel = modalRef.current;
        if (panel) {
            const focusables = panel.querySelectorAll(FOCUSABLE_SELECTOR);
            if (focusables.length > 0) {
                focusables[0].focus();
            } else {
                panel.focus();
            }
        }

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onCloseRef.current?.();
                return;
            }

            if (e.key === 'Tab' && modalRef.current) {
                const focusables = Array.from(modalRef.current.querySelectorAll(FOCUSABLE_SELECTOR));
                if (focusables.length === 0) {
                    e.preventDefault();
                    return;
                }
                const first = focusables[0];
                const last = focusables[focusables.length - 1];

                if (e.shiftKey) {
                    if (document.activeElement === first || !modalRef.current.contains(document.activeElement)) {
                        e.preventDefault();
                        last.focus();
                    }
                } else if (document.activeElement === last || !modalRef.current.contains(document.activeElement)) {
                    e.preventDefault();
                    first.focus();
                }
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.body.style.overflow = previousOverflow;
            if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
                previousFocusRef.current.focus();
            }
        };
    }, [isOpen]);

    if (!isOpen) return null;

    const sizeClass = styles[`modal--${size}`] || styles['modal--md'];

    const modalNode = (
        <div
            className={styles.backdrop}
            onMouseDown={(e) => {
                if (closeOnOverlay && e.target === e.currentTarget && onClose) {
                    onClose();
                }
            }}
        >
            <div
                ref={modalRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                tabIndex={-1}
                className={`${styles.modal} ${sizeClass} ${className}`.trim()}
            >
                <div className={styles.header}>
                    <div className={styles.titleWrap}>
                        {icon && <div className={styles.iconBox}>{renderModalIcon(icon)}</div>}
                        {title && <h2 id={titleId} className={styles.title}>{title}</h2>}
                    </div>
                    <button
                        type="button"
                        className={styles.closeBtn}
                        onClick={onClose}
                        aria-label="بستن"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                <div className={styles.body}>{children}</div>

                {footer && <div className={styles.footer}>{footer}</div>}
            </div>
        </div>
    );

    if (typeof document !== 'undefined') {
        return createPortal(modalNode, document.body);
    }

    return modalNode;
}
