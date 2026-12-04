'use client';

/**
 * @file src/components/admin/Orders/ByeMoney/ByeMoneySettlementArchiveModal.jsx
 * @description مودال آرشیو و بایگانی دوره‌های تسویه‌شده بای‌مانی (با ظاهر کلاسیک SettlementArchiveModal)
 */

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Folder, Calendar, ShoppingBag, CreditCard, ChevronLeft, Loader2, AlertCircle } from 'lucide-react';
import styles from '../OrdersTable.module.scss';

const TZ = 'Asia/Tehran';
const fa = (n) => new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(Number(n || 0));

export default function ByeMoneySettlementArchiveModal({
    isOpen,
    onClose,
    onSelectPeriod,
    activePeriodId = null,
}) {
    const [periods, setPeriods] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!isOpen) return;

        let isCancelled = false;
        async function loadPeriods() {
            setIsLoading(true);
            setError(null);
            try {
                const res = await fetch('/api/admin/order-settlements?page=1&pageSize=100');
                const json = await res.json().catch(() => ({}));
                if (!res.ok || !json?.success) {
                    throw new Error(json?.error || 'خطا در واکشی دوره‌های تسویه');
                }
                if (!isCancelled) {
                    setPeriods(json.data?.items || []);
                }
            } catch (err) {
                if (!isCancelled) {
                    setError(err.message || 'خطا در واکشی دوره‌های تسویه');
                }
            } finally {
                if (!isCancelled) {
                    setIsLoading(false);
                }
            }
        }

        loadPeriods();
        return () => {
            isCancelled = true;
        };
    }, [isOpen]);

    if (!isOpen) return null;

    const formatDate = (dateStr) => {
        if (!dateStr) return '—';
        try {
            return new Intl.DateTimeFormat('fa-IR', {
                timeZone: TZ,
                year: 'numeric',
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
            }).format(new Date(dateStr));
        } catch {
            return dateStr;
        }
    };

    const modalContent = (
        <div className={styles.modal_backdrop} style={{ zIndex: 99999 }} onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="bm-archive-modal-title">
            <div
                className={styles.modal}
                style={{ maxWidth: '650px' }}
                onClick={(e) => e.stopPropagation()}
            >
                <div className={styles.modal__header}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Folder size={22} style={{ color: 'var(--color-title-hover)' }} />
                        <h3 id="bm-archive-modal-title" className={styles.modal__title}>
                            بایگانی سفارش‌ها
                        </h3>
                    </div>
                    <button
                        type="button"
                        className={styles.modal__close}
                        onClick={onClose}
                        aria-label="بستن"
                    >
                        <X size={20} />
                    </button>
                </div>

                <p style={{ fontSize: '0.85rem', color: 'var(--color-card-text)', margin: 0 }}>
                    لیست دوره‌های مالی بسته‌شده و آرشیو سفارش‌های مربوط به هر دوره.
                </p>

                <div style={{ maxHeight: '55vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingLeft: '4px' }}>
                    {isLoading ? (
                        <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--color-card-text)' }}>
                            <Loader2 size={28} className={styles.spin} style={{ margin: '0 auto 8px' }} />
                            <p style={{ fontSize: '0.85rem' }}>در حال بارگذاری لیست دوره‌ها...</p>
                        </div>
                    ) : error ? (
                        <div
                            role="alert"
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                background: 'rgba(239, 68, 68, 0.12)',
                                color: 'var(--color-error)',
                                padding: '12px',
                                borderRadius: '8px',
                                fontSize: '0.85rem',
                            }}
                        >
                            <AlertCircle size={18} />
                            <span>{error}</span>
                        </div>
                    ) : periods.length === 0 ? (
                        <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--color-card-text)' }}>
                            <Folder size={40} style={{ opacity: 0.3, margin: '0 auto 10px' }} />
                            <p style={{ fontSize: '0.9rem', margin: 0 }}>هنوز هیچ دوره تسویه‌ای ثبت نشده است.</p>
                            <span style={{ fontSize: '0.8rem', opacity: 0.7 }}>
                                پس از تسویه حساب با فروشندگان، با کلیک بر روی دکمه «بستن دوره و تسویه»، دوره‌های قبلی در اینجا آرشیو می‌شوند.
                            </span>
                        </div>
                    ) : (
                        periods.map((p) => {
                            const isCurrentSelected = activePeriodId && String(activePeriodId) === String(p.periodId);

                            return (
                                <div
                                    key={p.periodId}
                                    style={{
                                        border: isCurrentSelected
                                            ? '1.5px solid var(--color-title-hover)'
                                            : '1px solid rgba(212, 175, 55, 0.15)',
                                        background: isCurrentSelected
                                            ? 'rgba(212, 175, 55, 0.1)'
                                            : 'rgba(0, 0, 0, 0.25)',
                                        borderRadius: '12px',
                                        padding: '16px',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: '10px',
                                        transition: 'all 0.2s',
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <span style={{ fontSize: '1.2rem' }}>📁</span>
                                            <strong style={{ fontSize: '0.95rem', color: 'var(--color-text-primary)' }}>
                                                {p.title || 'دورهٔ بدون عنوان'}
                                            </strong>
                                            {isCurrentSelected && (
                                                <span
                                                    style={{
                                                        background: 'var(--color-title-hover)',
                                                        color: '#000',
                                                        fontSize: '0.7rem',
                                                        fontWeight: 'bold',
                                                        padding: '2px 8px',
                                                        borderRadius: '12px',
                                                    }}
                                                >
                                                    در حال مشاهده
                                                </span>
                                            )}
                                        </div>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', color: 'var(--color-card-text)' }}>
                                            <Calendar size={13} />
                                            <span>{formatDate(p.closedAtUtc)}</span>
                                            {p.closedByName && <span>· توسط {p.closedByName}</span>}
                                        </div>
                                    </div>

                                    <div
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: '8px',
                                            background: 'rgba(0, 0, 0, 0.3)',
                                            padding: '10px 14px',
                                            borderRadius: '8px',
                                        }}
                                    >
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <ShoppingBag size={15} style={{ color: 'var(--color-blue-light)' }} />
                                                <span style={{ fontSize: '0.8rem', color: 'var(--color-card-text)' }}>تعداد سفارش‌ها:</span>
                                                <strong style={{ fontSize: '0.85rem', color: 'var(--color-text-primary)' }}>
                                                    {fa(p.orderCount)}
                                                </strong>
                                            </div>

                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                <CreditCard size={15} style={{ color: 'var(--color-success)' }} />
                                                <span style={{ fontSize: '0.8rem', color: 'var(--color-card-text)' }}>جمع کل:</span>
                                                <strong style={{ fontSize: '0.85rem', color: 'var(--color-success)' }}>
                                                    {fa(p.totalNetAmountInNoor)} نور
                                                </strong>
                                            </div>
                                        </div>

                                        <div style={{ fontSize: '0.78rem', color: 'var(--color-card-text)', opacity: 0.9 }}>
                                            نور عادی: {fa(p.totalRegularNetAmountInNoor)} نور · نور هدیه: {fa(p.totalGiftNetAmountInNoor)} نور
                                        </div>
                                    </div>

                                    {p.note && (
                                        <p style={{ fontSize: '0.8rem', color: 'var(--color-card-text)', margin: 0, opacity: 0.85 }}>
                                            📝 {p.note}
                                        </p>
                                    )}

                                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '2px' }}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onSelectPeriod?.(p);
                                                onClose();
                                            }}
                                            style={{
                                                background: isCurrentSelected ? 'rgba(212, 175, 55, 0.2)' : 'var(--color-title-hover)',
                                                color: isCurrentSelected ? 'var(--color-text-primary)' : 'var(--color-bg-primary)',
                                                border: 'none',
                                                borderRadius: '6px',
                                                padding: '6px 14px',
                                                fontSize: '0.8rem',
                                                fontWeight: 'bold',
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '4px',
                                                transition: 'opacity 0.2s',
                                            }}
                                        >
                                            <span>مشاهده سفارش‌های این پوشه</span>
                                            <ChevronLeft size={14} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>

                <div className={styles.modal__actions} style={{ justifyContent: 'flex-start', marginTop: '8px' }}>
                    <button
                        type="button"
                        className={styles.modal__btn_cancel}
                        onClick={onClose}
                    >
                        بستن
                    </button>
                </div>
            </div>
        </div>
    );

    return mounted ? createPortal(modalContent, document.body) : modalContent;
}
