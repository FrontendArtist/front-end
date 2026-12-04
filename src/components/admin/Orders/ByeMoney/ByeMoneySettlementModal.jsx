'use client';

/**
 * @file src/components/admin/Orders/ByeMoney/ByeMoneySettlementModal.jsx
 * @description مودال بستن دوره مالی و ثبت سند تسویه حساب بایمانی (با ظاهر کلاسیک SettlementModal)
 */

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import styles from '../OrdersTable.module.scss';

const TITLE_MAX = 200;
const NOTE_MAX = 1000;

const fa = (n) => new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(Number(n || 0));

export default function ByeMoneySettlementModal({
    isOpen,
    onClose,
    onSuccess,
    onConflict,
    preview = null,
}) {
    const [title, setTitle] = useState('');
    const [note, setNote] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (isOpen) {
            setTitle('');
            setNote('');
            setError(null);
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const orderCount = preview?.orderCount ?? 0;
    const totalNoor = preview?.totalNetAmountInNoor ?? 0;
    const regularNoor = preview?.totalRegularNetAmountInNoor ?? 0;
    const giftNoor = preview?.totalGiftNetAmountInNoor ?? 0;

    async function handleSubmit(e) {
        e.preventDefault();
        if (!preview || orderCount <= 0) {
            setError('سفارش تسویه‌نشده‌ای در دوره جاری وجود ندارد.');
            return;
        }

        setIsLoading(true);
        setError(null);

        try {
            const res = await fetch('/api/admin/order-settlements', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: title.trim(),
                    note: note.trim(),
                    previewToken: preview.previewToken,
                }),
            });
            const json = await res.json().catch(() => ({}));

            if (res.ok && json?.success) {
                onSuccess?.(json.data);
                onClose();
                return;
            }

            if (res.status === 409) {
                onConflict?.(json?.error || 'فهرست سفارش‌های دوره تغییر کرده است؛ لطفاً دوباره بررسی کنید.');
                onClose();
                return;
            }

            setError(json?.error || 'خطا در ثبت تسویه');
        } catch (err) {
            setError(err.message || 'خطا در برقراری ارتباط با سرور');
        } finally {
            setIsLoading(false);
        }
    }

    const modalContent = (
        <div className={styles.modal_backdrop} style={{ zIndex: 99999 }} onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="bm-settle-modal-title">
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div className={styles.modal__header}>
                    <h3 id="bm-settle-modal-title" className={styles.modal__title}>
                        بستن دوره مالی و تسویه
                    </h3>
                    <button
                        type="button"
                        className={styles.modal__close}
                        onClick={onClose}
                        disabled={isLoading}
                        aria-label="بستن"
                    >
                        <X size={20} />
                    </button>
                </div>

                <div
                    style={{
                        background: 'rgba(0, 0, 0, 0.35)',
                        border: '1px solid rgba(212, 175, 55, 0.2)',
                        borderRadius: '12px',
                        padding: '16px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '12px',
                    }}
                >
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <span style={{ fontSize: '0.8rem', color: 'var(--color-card-text)' }}>
                                سفارش‌های آماده تسویه:
                            </span>
                            <strong style={{ fontSize: '1.1rem', color: 'var(--color-text-primary)' }}>
                                {fa(orderCount)} سفارش
                            </strong>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <span style={{ fontSize: '0.8rem', color: 'var(--color-card-text)' }}>
                                مبلغ کل قابل تسویه:
                            </span>
                            <strong style={{ fontSize: '1.1rem', color: 'var(--color-success)' }}>
                                {fa(totalNoor)} نور
                            </strong>
                        </div>
                    </div>

                    <div
                        style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '12px',
                            paddingTop: '10px',
                            borderTop: '1px solid rgba(212, 175, 55, 0.14)',
                            fontSize: '0.82rem',
                            color: 'var(--color-card-text)',
                        }}
                    >
                        <span>نور عادی: <strong style={{ color: 'var(--color-text-primary)' }}>{fa(regularNoor)} نور</strong></span>
                        <span>·</span>
                        <span>نور هدیه: <strong style={{ color: 'var(--color-title-hover)' }}>{fa(giftNoor)} نور</strong></span>
                    </div>

                    <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--color-card-text)', opacity: 0.85, lineHeight: 1.6 }}>
                        فقط سفارش‌های پرداخت‌شده‌ای که همهٔ کالاهایشان ارسال شده ثبت می‌شوند؛ بستن دوره فقط ثبت گزارش است و نوری جابه‌جا نمی‌شود.
                    </p>
                </div>

                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div className={styles.modal__field}>
                        <label className={styles.modal__label} htmlFor="bm-settle-title">
                            عنوان دورهٔ تسویه (اختیاری)
                        </label>
                        <input
                            id="bm-settle-title"
                            type="text"
                            className={styles.modal__input}
                            placeholder="مثال: تسویه با فروشندگان — نیمه دوم اسفند"
                            value={title}
                            maxLength={TITLE_MAX}
                            onChange={(e) => setTitle(e.target.value)}
                            disabled={isLoading}
                        />
                    </div>

                    <div className={styles.modal__field}>
                        <label className={styles.modal__label} htmlFor="bm-settle-note">
                            یادداشت (اختیاری)
                        </label>
                        <textarea
                            id="bm-settle-note"
                            className={styles.modal__input}
                            rows={3}
                            placeholder="مثلاً مبنای انتقال نور هدیه"
                            value={note}
                            maxLength={NOTE_MAX}
                            onChange={(e) => setNote(e.target.value)}
                            disabled={isLoading}
                            style={{ resize: 'vertical' }}
                        />
                    </div>

                    {error && (
                        <div
                            role="alert"
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                background: 'rgba(239, 68, 68, 0.12)',
                                border: '1px solid var(--color-error)',
                                color: 'var(--color-error)',
                                padding: '10px 12px',
                                borderRadius: '8px',
                                fontSize: '0.85rem',
                            }}
                        >
                            <AlertCircle size={18} />
                            <span>{error}</span>
                        </div>
                    )}

                    <div className={styles.modal__actions}>
                        <button
                            type="button"
                            className={styles.modal__btn_cancel}
                            onClick={onClose}
                            disabled={isLoading}
                        >
                            انصراف
                        </button>
                        <button
                            type="submit"
                            className={styles.modal__btn_save}
                            disabled={isLoading || orderCount <= 0}
                            style={{
                                background: 'var(--color-success)',
                                color: '#fff',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                justifyContent: 'center',
                            }}
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 size={16} className={styles.spin} />
                                    در حال ثبت تسویه...
                                </>
                            ) : (
                                <>
                                    <CheckCircle size={16} />
                                    تایید و بستن دوره مالی
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );

    return mounted ? createPortal(modalContent, document.body) : modalContent;
}
