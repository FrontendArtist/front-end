'use client';

/**
 * @file src/components/admin/Orders/ReceiptModal.jsx
 * @description مودال نمایش تصویر رسید پرداخت کارت‌به‌کارت
 *
 * عملکرد:
 *   - تصویر رسید آپلودشده توسط کاربر را نمایش می‌دهد.
 *   - دو دکمه دارد: "تأیید پرداخت" و "رد کردن".
 *   - پس از تأیید، paymentStatus به 'paid' تغییر می‌کند.
 *   - پس از رد، paymentStatus به 'rejected' تغییر می‌کند.
 *
 * @param {object}   props
 * @param {object}   props.order       - سفارش کامل
 * @param {Function} props.onClose     - بستن مودال
 * @param {Function} props.onUpdate    - callback پس از آپدیت موفق (داده جدید)
 */

import { useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, FileText, X, Zap } from 'lucide-react';
import styles from './OrdersTable.module.scss';
import { updateOrderStatus } from '@/lib/client/admin/ordersClient';
import { triggerLightUpdate } from '@/store/useLightStore';
import Can from '@/components/admin/Permissions/Can';
import { ADMIN_PERMISSIONS } from '@/config/adminPermissions';

/**
 * استخراج شناسه یکتای تاپ‌آپ بای‌مانی (GUID) از فیلدها یا توضیحات سفارش
 */
function extractTopUpId(order) {
    if (!order) return null;
    if (order.topUpId) return order.topUpId;
    if (order.topUpRequestId) return order.topUpRequestId;
    const notes = order.notes || '';
    const tagMatch = notes.match(/\[(?:TOPUP_ID|BYEMONEY_TOPUP_ID):([0-9a-fA-F-]{36})\]/i);
    if (tagMatch) return tagMatch[1];
    const guidMatch = notes.match(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/);
    if (guidMatch) return guidMatch[0];
    if (order.trackingNumber && /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(order.trackingNumber.trim())) {
        return order.trackingNumber.trim();
    }
    return null;
}

function extractLightAmount(order) {
    if (!order) return 0;
    if (order.lightAmount) return Number(order.lightAmount);
    const notes = order.notes || '';
    const match = notes.match(/\[LIGHT_AMOUNT:(\d+)\]/i);
    if (match) return parseInt(match[1], 10);
    // حدس از متن آزاد یا مبلغ ریالی ممنوع؛ نبود مقدار ساخت‌یافته را سرور رد می‌کند
    return 0;
}

export default function ReceiptModal({ order, onClose, onUpdate }) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [isRejecting, setIsRejecting] = useState(false);
    const [rejectionReason, setRejectionReason] = useState(order.rejectionReason || '');

    const topUpId = extractTopUpId(order);
    const lightAmount = extractLightAmount(order);

    /**
     * ارسال درخواست PUT به API Route ادمین
     * @param {'paid'|'rejected'|'failed'} newStatus
     * @param {string} [reason]
     */
    async function handleDecision(newStatus, reason = '') {
        setLoading(true);
        setError(null);

        try {
            const isPaid = newStatus === 'paid';
            const isFailed = newStatus === 'failed' || newStatus === 'rejected';
            const finalReason = reason.trim() || 'فیش واریزی معتبر نمی‌باشد';

            const updatePayload = {
                documentId: order.documentId,
                paymentStatus: isFailed ? 'rejected' : newStatus,
                topUpId: topUpId || undefined,
                confirmedAmount: lightAmount || undefined,
                rejectionReason: isFailed ? finalReason : null,
                ...(isPaid ? { orderStatus: 'paid', rejectionReason: null } : {}),
                ...(isFailed ? { orderStatus: 'canceled', rejectionReason: finalReason } : {}),
            };

            await updateOrderStatus(order.id, updatePayload);

            if (isPaid) {
                triggerLightUpdate();
            }

            // callback به OrdersTable برای آپدیت state محلی
            onUpdate(order.id, {
                paymentStatus: isFailed ? 'rejected' : newStatus,
                ...(isPaid ? { orderStatus: 'paid', rejectionReason: null } : {}),
                ...(isFailed ? { orderStatus: 'canceled', rejectionReason: finalReason } : {}),
            });
            onClose();
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        // backdrop overlay
        <div className={styles.modal_backdrop} onClick={onClose} role="dialog" aria-modal="true">
            <div
                className={styles.modal}
                onClick={(e) => e.stopPropagation()} // جلوگیری از بسته شدن با کلیک روی مودال
            >
                {/* ── سرصفحه ──────────────────────────────────────── */}
                <div className={styles.modal__header}>
                    <h2 className={styles.modal__title}>رسید پرداخت</h2>
                    <button className={styles.modal__close} onClick={onClose} aria-label="بستن">
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                {/* ── اطلاعات سفارش ────────────────────────────────── */}
                <div className={styles.modal__meta}>
                    <span>سفارش: <strong>{order.orderNumber}</strong></span>
                    <span>کاربر: <strong>{order.fullName || order.cardHolderName || order.user?.username || '—'}</strong></span>
                    {order.cardHolderName && (
                        <span>نام صاحب کارت: <strong>{order.cardHolderName}</strong></span>
                    )}
                    <span>
                        مبلغ: <strong>
                            {new Intl.NumberFormat('fa-IR').format(order.totalPrice)} تومان
                        </strong>
                    </span>
                </div>

                {/* ── شناسه متصل به سامانه ByeMoney ─────────────── */}
                {topUpId && (
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        background: 'rgba(59, 130, 246, 0.08)',
                        border: '1px solid rgba(59, 130, 246, 0.25)',
                        color: 'var(--color-primary, #3b82f6)',
                        fontSize: 'var(--font-xs)',
                        marginTop: '8px',
                        direction: 'rtl'
                    }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <Zap size={14} aria-hidden="true" /> <strong>شناسه پیگیری شارژ کیف نور:</strong>
                        </span>
                        <code style={{ fontFamily: 'monospace', letterSpacing: '0.5px', direction: 'ltr' }}>{topUpId}</code>
                    </div>
                )}

                {/* ── تصویر رسید ──────────────────────────────────── */}
                <div className={styles.modal__receipt}>
                    {order.receiptImageUrl ? (
                        <a href={order.receiptImageUrl} target="_blank" rel="noopener noreferrer">
                            <img
                                src={order.receiptImageUrl}
                                alt="رسید پرداخت"
                                className={styles.modal__receipt_img}
                            />
                            <span className={styles.modal__receipt_hint}>برای بزرگ‌نمایی کلیک کنید</span>
                        </a>
                    ) : (
                        <div className={styles.modal__receipt_empty}>
                            <FileText size={32} aria-hidden="true" />
                            <p>تصویر رسیدی ضمیمه نشده است.</p>
                        </div>
                    )}
                </div>

                {/* ── نمایش دلیل رد قبلی در صورت وجود ─────────────── */}
                {order.rejectionReason && !isRejecting && (
                    <div className={styles.responsiveTextSm} style={{
                        margin: '12px 0',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        background: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid rgba(239, 68, 68, 0.25)',
                        color: 'var(--color-error)',
                    }}>
                        <strong>علت رد قبلی:</strong> {order.rejectionReason}
                    </div>
                )}

                {/* ── پیام خطا ────────────────────────────────────── */}
                {error && (
                    <p className={styles.modal__error} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <AlertTriangle size={16} aria-hidden="true" />
                        <span>{error}</span>
                    </p>
                )}

                {/* ── بخش ورود دلیل رد پرداخت ───────────────────────── */}
                {isRejecting ? (
                    <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                        padding: '12px',
                        background: 'rgba(239, 68, 68, 0.05)',
                        border: '1px solid rgba(239, 68, 68, 0.2)',
                        borderRadius: '10px',
                        marginTop: '12px'
                    }}>
                        <label className={styles.responsiveTextSm} style={{ fontWeight: 'bold', color: 'var(--color-error)' }}>
                            علت رد پرداخت (این دلیل برای کاربر در بخش سفارش نمایش داده می‌شود):
                        </label>
                        <textarea
                            value={rejectionReason}
                            onChange={(e) => setRejectionReason(e.target.value)}
                            placeholder="مثلاً: تصویر فیش ناخوانا است / مبلغ واریز شده مغایرت دارد / فیش تکراری است..."
                            rows={3}
                            className={styles.responsiveTextSm}
                            style={{
                                width: '100%',
                                padding: '10px 12px',
                                borderRadius: '8px',
                                border: '1px solid rgba(239, 68, 68, 0.3)',
                                background: 'var(--color-bg-primary)',
                                color: 'inherit',
                                fontFamily: 'inherit',
                                resize: 'vertical'
                            }}
                        />
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '4px' }}>
                            <button
                                type="button"
                                className={`${styles.btn} ${styles['btn--ghost']}`}
                                onClick={() => setIsRejecting(false)}
                                disabled={loading}
                            >
                                انصراف
                            </button>
                            <button
                                type="button"
                                className={`${styles.btn} ${styles['btn--danger']}`}
                                onClick={() => handleDecision('rejected', rejectionReason)}
                                disabled={loading || !rejectionReason.trim()}
                            >
                                {loading ? 'در حال ثبت...' : 'ثبت قطعی رد پرداخت'}
                            </button>
                        </div>
                    </div>
                ) : (
                    /* ── دکمه‌های تصمیم / وضعیت ────────────────────────── */
                    <div className={styles.modal__actions}>
                        {order.paymentStatus === 'paid' ? (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', flexWrap: 'wrap', gap: '8px' }}>
                                <span className={styles.responsiveTextSm} style={{ color: 'var(--color-success)', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                    <CheckCircle2 size={16} aria-hidden="true" />
                                    <span>پرداخت این سفارش تأیید شده است</span>
                                </span>
                                <button
                                    type="button"
                                    className={`${styles.btn} ${styles['btn--ghost']}`}
                                    onClick={onClose}
                                >
                                    بستن
                                </button>
                            </div>
                        ) : (
                            <Can
                                permission={ADMIN_PERMISSIONS.TOPUP_REVIEW}
                                fallback={
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '8px' }}>
                                        <span style={{ color: 'var(--admin-muted)', fontSize: 'var(--font-xs)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                            <AlertTriangle size={14} aria-hidden="true" />
                                            <span>حساب شما مجوز مالی بررسی و تعیین وضعیت فیش‌ها (TopUp.Review) را ندارد.</span>
                                        </span>
                                        <button
                                            type="button"
                                            className={`${styles.btn} ${styles['btn--ghost']}`}
                                            onClick={onClose}
                                        >
                                            بستن
                                        </button>
                                    </div>
                                }
                            >
                                <button
                                    type="button"
                                    className={`${styles.btn} ${styles['btn--danger']}`}
                                    onClick={() => setIsRejecting(true)}
                                    disabled={loading}
                                >
                                    <X size={16} aria-hidden="true" />
                                    رد پرداخت
                                </button>
                                <button
                                    type="button"
                                    className={`${styles.btn} ${styles['btn--success']}`}
                                    onClick={() => handleDecision('paid')}
                                    disabled={loading}
                                >
                                    {loading ? '...' : (
                                        <>
                                            <Check size={16} aria-hidden="true" />
                                            تأیید پرداخت
                                        </>
                                    )}
                                </button>
                            </Can>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
