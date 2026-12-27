'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import styles from './PaymentReference.module.scss';

export default function PaymentReference({ value, label = '' }) {
    const [feedback, setFeedback] = useState('');
    if (!value) return null;
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(String(value));
            setFeedback('کپی شد');
        } catch {
            setFeedback('کپی ناموفق بود');
        }
    };
    return (
        <span className={styles.reference}>
            {label && <span className={styles.label}>{label}</span>}
            <bdi className={styles.code} dir="ltr" title={String(value)}>{value}</bdi>
            <button type="button" className={styles.copy} onClick={copy}
                aria-label={`کپی ${label || 'کد پیگیری'}`} title={feedback || 'کپی کد'}>
                {feedback === 'کپی شد' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            </button>
            <span className={styles.feedback} role="status">{feedback}</span>
        </span>
    );
}
