'use client';

/**
 * @file src/components/admin/Orders/PostexResetControl.jsx
 * @description کنترل بازنشانی مرسولهٔ لغوشدهٔ پستکس و پیگیری تأیید استرداد کرایه آن.
 *
 * هر دو فرم به‌صورت پیش‌فرض جمع هستند تا مزاحم جریان عادی ارسال نشوند.
 * پس از بازنشانی، ارسال دستی مستقل است و نیازی به انتظار برای استرداد کرایه نیست.
 */

import { useEffect, useId, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import AdminBadge from '../Shared/AdminBadge';
import AdminButton from '../Shared/AdminButton';
import { AdminField, AdminInput, AdminTextarea } from '../Shared/AdminField';
import { isPostexCancellationPending } from '@/lib/admin/orderDisplay';
import styles from './PhysicalDeliveryControl.module.scss';

const RIALS_PER_TOMAN = 10;
const costFormatter = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });

function formatShipmentCost(costIrr, currency) {
    if (costIrr == null || Number.isNaN(Number(costIrr))) return 'نامشخص';
    const amount = Number(costIrr);
    const normalizedCurrency = String(currency || 'IRR').trim().toUpperCase();
    if (normalizedCurrency === 'IRR' || normalizedCurrency === 'RIAL') {
        return `${costFormatter.format(amount / RIALS_PER_TOMAN)} تومان`;
    }
    return `${costFormatter.format(amount)} ${normalizedCurrency}`;
}

function formatDateTime(value) {
    if (!value) return null;
    try {
        return new Intl.DateTimeFormat('fa-IR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(value));
    } catch {
        return null;
    }
}

export function canResetPostexShipment(detail, isPaid) {
    if (!isPaid || !detail?.cartId || detail?.cancelledPostexShipment) return null;
    const items = (detail?.items || []).filter(
        (item) => String(item.itemType || item.type || '').toLowerCase() === 'product' && item.purchaseId
    );
    const activeItems = items.filter((item) => {
        const totalQty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
        const cancelledQty = Math.min(Number(item.cancelledQuantity) || 0, totalQty);
        return cancelledQty < totalQty;
    });
    const inactiveWithParcel = items.some((item) => {
        const totalQty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
        const cancelledQty = Math.min(Number(item.cancelledQuantity) || 0, totalQty);
        return cancelledQty >= totalQty && Boolean(item.providerParcelId);
    });
    const parcelId = activeItems[0]?.providerParcelId;
    if (!parcelId || inactiveWithParcel) return null;

    const allEligible = activeItems.every((item) => {
        const totalQty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
        const cancelledQty = Math.min(Number(item.cancelledQuantity) || 0, totalQty);
        const remainingQty = totalQty - cancelledQty;
        const partialMismatch = cancelledQty > 0
            && (item.carrierParcelQuantity == null || Number(item.carrierParcelQuantity) !== remainingQty);
        const hasClosedRefund = Boolean(item.closedParcelRefundedAtUtc)
            || item.closedParcelRefundStatus === 'Refunded';
        return item.trackingProvider === 'PostEx'
            && item.providerParcelId === parcelId
            && item.physicalDeliveryStatus === 'Shipped'
            && !item.carrierReturnResolution
            && !item.carrierAlertCode
            && !hasClosedRefund
            && !partialMismatch;
    });

    return allEligible ? parcelId : null;
}

export default function PostexResetControl({ detail, isPaid, onApplied }) {
    const fieldId = useId();
    const history = detail?.cancelledPostexShipment || null;
    const isHistoryMode = Boolean(history);
    const isCancellationPending = isPostexCancellationPending(history);
    const parcelId = canResetPostexShipment(detail, isPaid);

    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [confirmed, setConfirmed] = useState(false);
    const [pendingMode, setPendingMode] = useState(false);
    const [requestNumber, setRequestNumber] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setOpen(false);
        setReason('');
        setConfirmed(false);
        setPendingMode(false);
        setRequestNumber('');
        setError('');
    }, [detail?.cartId, isHistoryMode, isCancellationPending, Boolean(history?.refundConfirmedAtUtc)]);

    if (!history && !parcelId) return null;

    const resetForm = () => {
        setReason('');
        setConfirmed(false);
        setPendingMode(false);
        setRequestNumber('');
        setError('');
        setOpen(false);
    };

    const submit = async () => {
        if (busy || (!isCancellationPending && (!reason.trim() || !confirmed))
            || (!history && pendingMode && !requestNumber.trim())) return;
        setBusy(true);
        setError('');
        try {
            const action = isCancellationPending ? 'confirm-postex-cancellation'
                : history ? 'confirm-postex-refund' : 'reset-postex';
            const body = history
                ? isCancellationPending ? { parcelId: history.parcelId } : { evidence: reason.trim() }
                : { parcelId, reason: reason.trim(), neverHandedOver: true,
                    ...(pendingMode ? { cancellationRequestNumber: requestNumber.trim() } : {}) };
            const response = await fetch(
                `/api/admin/carts/${encodeURIComponent(detail.cartId)}/shipments/${action}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                }
            );
            if (!response.ok) {
                const data = await response.json().catch(() => null);
                throw new Error(
                    data?.error || (isCancellationPending ? 'لغو قطعی هنوز از پستکس تأیید نشد.'
                        : history ? 'ثبت تأیید استرداد کرایه انجام نشد.' : 'اصلاح اطلاعات پستکس انجام نشد.')
                );
            }
            resetForm();
            onApplied?.(isCancellationPending ? 'cancellation-confirmed' : history ? 'refund-confirmed' : 'reset');
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    if (!history) {
        if (!open) {
            return (
                <div className={styles.postexResetSection} data-testid="postex-reset-section">
                    <AdminButton
                        variant="secondary"
                        size="sm"
                        icon={RotateCcw}
                        className={styles.postexResetTrigger}
                        onClick={() => setOpen(true)}
                        data-testid="postex-reset-open"
                    >
                        اصلاح ثبت اشتباه پستکس
                    </AdminButton>
                </div>
            );
        }

        return (
            <div className={styles.postexResetSection} data-testid="postex-reset-section">
                <div className={`${styles.postexResetCard} ${styles['postexResetCard--warning']}`}>
                    <div className={styles.postexResetHeader}>
                        <span className={styles.postexResetTitle}>
                            <RotateCcw size={14} aria-hidden="true" />
                            اصلاح ثبت اشتباه پستکس
                        </span>
                        <AdminBadge variant="warning" text="عملیات استثنایی" />
                    </div>
                    <p className={styles.postexResetNote}>
                        ابتدا درخواست لغو را در پستکس ثبت کنید؛ سامانه پیش از بازنشانی، وضعیت همین مرسوله را استعلام می‌گیرد.
                    </p>
                    <div className={styles.postexResetForm}>
                        <AdminField htmlFor={fieldId} label="علت اصلاح ارسال" required>
                            <AdminTextarea
                                id={fieldId}
                                rows={2}
                                maxLength={1000}
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                                disabled={busy}
                                placeholder="مثلاً ثبت اشتباه با مبدأ یا سایز نادرست پیش از تحویل به پستکس"
                            />
                        </AdminField>
                        <label className={styles.resolveOption}>
                            <input type="checkbox" checked={pendingMode} disabled={busy}
                                onChange={(event) => { setPendingMode(event.target.checked); setConfirmed(false); }} />
                            <span>لغو در انتظار تأیید پستکس است</span>
                        </label>
                        {pendingMode && (
                            <AdminField htmlFor={`${fieldId}-request`} label="شماره درخواست یا تیکت لغو پستکس" required>
                                <AdminInput id={`${fieldId}-request`} value={requestNumber} maxLength={200}
                                    onChange={(event) => setRequestNumber(event.target.value)} disabled={busy} />
                            </AdminField>
                        )}
                        <label className={styles.resolveOption}>
                            <input
                                type="checkbox"
                                checked={confirmed}
                                disabled={busy}
                                onChange={(event) => setConfirmed(event.target.checked)}
                            />
                            <span>{pendingMode
                                ? 'مرسوله به حمل‌کننده تحویل نشده و درخواست لغو در پستکس ثبت شده است.'
                                : 'مرسوله به حمل‌کننده تحویل نشده و لغو آن در پستکس قطعی است.'}</span>
                        </label>
                        <div className={styles.postexResetActions}>
                            <AdminButton
                                variant="danger"
                                size="sm"
                                onClick={submit}
                                loading={busy}
                                disabled={busy || !confirmed || !reason.trim() || (pendingMode && !requestNumber.trim())}
                            >
                                بازگشت به آماده‌سازی برای ارسال دستی
                            </AdminButton>
                            <AdminButton
                                variant="secondary"
                                size="sm"
                                onClick={resetForm}
                                disabled={busy}
                            >
                                انصراف
                            </AdminButton>
                        </div>
                    </div>
                    {error && (
                        <p role="alert" className={`${styles.message} ${styles['message--error']}`}>
                            {error}
                        </p>
                    )}
                </div>
            </div>
        );
    }

    const isRefundConfirmed = Boolean(history.refundConfirmedAtUtc);
    const resetAtLabel = formatDateTime(history.resetAtUtc);
    const refundConfirmedAtLabel = formatDateTime(history.refundConfirmedAtUtc);

    return (
        <div className={styles.postexResetSection} data-testid="postex-reset-history">
            <div
                className={`${styles.postexResetCard} ${
                    isRefundConfirmed ? styles['postexResetCard--success'] : styles['postexResetCard--warning']
                }`}
            >
                <div className={styles.postexResetHeader}>
                    <span className={styles.postexResetTitle}>
                        {isRefundConfirmed ? (
                            <CheckCircle2 size={14} aria-hidden="true" />
                        ) : (
                            <AlertTriangle size={14} aria-hidden="true" />
                        )}
                        مرسولهٔ قبلی پستکس
                    </span>
                    <AdminBadge
                        variant={isRefundConfirmed ? 'success' : 'warning'}
                        text={isRefundConfirmed ? 'استرداد کامل تأیید شده' : 'در انتظار استرداد کرایه'}
                    />
                </div>

                {!isRefundConfirmed && (
                    <p className={styles.postexResetNote}>
                        ارسال دستی مستقل است؛ برای ارسال این سفارش منتظر استرداد کرایه نمانید.
                    </p>
                )}

                <div className={styles.postexResetMeta}>
                    <div className={styles.postexResetRow}>
                        <span className={styles.postexResetKey}>وضعیت لغو:</span>
                        <AdminBadge variant={isCancellationPending ? 'warning' : 'success'}
                            text={isCancellationPending ? 'در انتظار تأیید لغو پستکس' : 'لغو قطعی تأیید شده'} />
                    </div>
                    {history.cancellationRequestNumber && (
                        <div className={styles.postexResetRow}>
                            <span className={styles.postexResetKey}>شماره درخواست لغو:</span>
                            <bdi className={styles.postexResetValue}>{history.cancellationRequestNumber}</bdi>
                        </div>
                    )}
                    {history.cancellationConfirmedAtUtc && (
                        <div className={styles.postexResetRow}>
                            <span className={styles.postexResetKey}>زمان تأیید لغو:</span>
                            <span className={styles.postexResetValue}>{formatDateTime(history.cancellationConfirmedAtUtc)}</span>
                        </div>
                    )}
                    <div className={styles.postexResetRow}>
                        <span className={styles.postexResetKey}>شناسهٔ مرسوله:</span>
                        <bdi className={styles.postexResetValue} dir="ltr">{history.parcelId}</bdi>
                    </div>
                    <div className={styles.postexResetRow}>
                        <span className={styles.postexResetKey}>کرایهٔ قبلی:</span>
                        <span className={styles.postexResetValue}>
                            {formatShipmentCost(history.costIrr, history.currency)}
                        </span>
                    </div>
                    {resetAtLabel && (
                        <div className={styles.postexResetRow}>
                            <span className={styles.postexResetKey}>زمان بازنشانی:</span>
                            <span className={styles.postexResetValue}>{resetAtLabel}</span>
                        </div>
                    )}
                    {history.reason && (
                        <div className={styles.postexResetRow}>
                            <span className={styles.postexResetKey}>علت بازنشانی:</span>
                            <span className={styles.postexResetValue}>{history.reason}</span>
                        </div>
                    )}
                    {isRefundConfirmed && refundConfirmedAtLabel && (
                        <div className={styles.postexResetRow}>
                            <span className={styles.postexResetKey}>زمان تأیید استرداد:</span>
                            <span className={styles.postexResetValue}>{refundConfirmedAtLabel}</span>
                        </div>
                    )}
                    {isRefundConfirmed && history.refundEvidence && (
                        <div className={styles.postexResetRow}>
                            <span className={styles.postexResetKey}>مدرک استرداد:</span>
                            <span className={styles.postexResetValue}>{history.refundEvidence}</span>
                        </div>
                    )}
                </div>

                {isCancellationPending && (
                    <div className={styles.postexResetActions}>
                        <AdminButton variant="secondary" size="sm" onClick={submit} loading={busy} disabled={busy}>
                            بررسی و ثبت تأیید نهایی لغو
                        </AdminButton>
                    </div>
                )}

                {!isCancellationPending && !isRefundConfirmed && (
                    open ? (
                        <div className={styles.postexResetForm}>
                            <AdminField htmlFor={fieldId} label="مدرک استرداد کامل کرایه" required>
                                <AdminTextarea
                                    id={fieldId}
                                    rows={2}
                                    maxLength={1000}
                                    value={reason}
                                    onChange={(event) => setReason(event.target.value)}
                                    disabled={busy}
                                    placeholder="مثلاً شماره پیگیری تراکنش استرداد در کیف پول پستکس و تاریخ واریز"
                                />
                            </AdminField>
                            <label className={styles.resolveOption}>
                                <input
                                    type="checkbox"
                                    checked={confirmed}
                                    disabled={busy}
                                    onChange={(event) => setConfirmed(event.target.checked)}
                                />
                                <span>بازگشت کامل کرایه به حساب پستکس را بررسی کردم.</span>
                            </label>
                            <div className={styles.postexResetActions}>
                                <AdminButton
                                    variant="success"
                                    size="sm"
                                    onClick={submit}
                                    loading={busy}
                                    disabled={busy || !confirmed || !reason.trim()}
                                >
                                    ثبت تأیید استرداد کرایه
                                </AdminButton>
                                <AdminButton
                                    variant="secondary"
                                    size="sm"
                                    onClick={resetForm}
                                    disabled={busy}
                                >
                                    انصراف
                                </AdminButton>
                            </div>
                        </div>
                    ) : (
                        <div className={styles.postexResetActions}>
                            <AdminButton
                                variant="secondary"
                                size="sm"
                                onClick={() => setOpen(true)}
                                data-testid="postex-refund-open"
                            >
                                ثبت تأیید استرداد کرایه
                            </AdminButton>
                        </div>
                    )
                )}

                {error && (
                    <p role="alert" className={`${styles.message} ${styles['message--error']}`}>
                        {error}
                    </p>
                )}
            </div>
        </div>
    );
}
