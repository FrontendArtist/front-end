'use client';

/**
 * @file src/components/admin/Orders/ByeMoneyOrderPanel.jsx
 * @description پنل جزئیات سفارش بای‌مانی: اقلام، رسید (فقط Paid) و خط زمانی تلاش‌های خرید (TRACK-03)
 *
 * داده از route سروری /api/admin/orders/[id]/tracking می‌آید.
 * برگشت دستی نور قلم بسته‌شده فقط از route سروری closed-parcel-refund ثبت می‌شود.
 * اگر استرپی در دسترس نباشد فقط وضعیت بای‌مانی با هشدار نمایش داده می‌شود و پنل نمی‌شکند.
 * وضعیت شارژ با وضعیت خرید یکی نمایش داده نمی‌شود (TRACK-04): خط «شارژ» جدا از «نتیجهٔ نهایی سفارش» است.
 * وضعیت ارسال مرسوله یک‌بار برای کل سفارش است؛ برگشتی باز یا بسته‌شده بدون تسویه، دکمهٔ تحویل را می‌بندد.
 *
 * این کامپوننت روی صفحه سوار نیست. صفحهٔ سفارش‌ها یعنی سفارش‌های بای‌مانی در `/admin/orders`
 * با کشوی `OrderDrawer`؛ سفارش‌های قدیمی استرپی در `/admin/orders/legacy` هستند.
 * هوک داده (useOrderTracking) و بخش‌ها (OrderItemsList، Timeline، OrderWarnings) را کشو استفاده می‌کند.
 * دکمهٔ «ارسال به پستکس»، کد رهگیری و وضعیت مرسوله، هر کدام یک‌بار برای کل سفارش، داخل OrderItemsList هستند.
 */

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Ban, BookOpen, MapPin, Package, ReceiptText, ShoppingCart } from 'lucide-react';
import { fetchOrderTracking } from '@/lib/client/admin/ordersClient';
import { canShowReceipt, isPhysicalFullyCancelled } from '@/lib/admin/orderTracking';
import { getPhysicalDeliveryLabel } from '@/lib/physicalDelivery';
import CartShipmentControl, { ShipmentFeedback } from './CartShipmentControl';
import { SHIPMENT_PARCEL_STATE } from './shipmentParcelState';
import OrderDeliveryStatus from './OrderDeliveryStatus';
import OrderTrackingControl from './OrderTrackingControl';
import PostexResetControl from './PostexResetControl';
import ShipmentRefreshControl from './ShipmentRefreshControl';
import { carrierPaymentPendingSince, firstCarrierPaymentPending } from '@/lib/admin/shipmentRefresh';
import CarrierReturnResolveControl from './CarrierReturnResolveControl';
import CarrierAlertResolveControl from './CarrierAlertResolveControl';
import ClosedParcelRefundControl from './ClosedParcelRefundControl';
import {
    carrierReturnStatusOf, carrierAlertStatusOf, hasPendingCarrierAlert, CARRIER_ALERT_STATUS_LABELS,
} from '@/lib/admin/orderDisplay';
import { shippingOriginText } from '@/lib/shippingOrigin';
import PendingRestockNotice from './PendingRestockNotice';
import PhysicalCancelFlow from '@/components/physicalCancel/PhysicalCancelFlow';
import AdminButton from '../Shared/AdminButton';
import PaymentReference from '@/components/ui/PaymentReference/PaymentReference';
import styles from './OrdersTable.module.scss';

/**
 * آیا سبد واجد شرایط ساخت مرسولهٔ پستکس در سطح سبد است؟
 * شرط: سفارش پرداخت‌شده (Paid)، دارای cartId، و حداقل یک قلم فیزیکی فعال
 * (cancelledQuantity < quantity) در وضعیت Preparing بدون مرسولهٔ موجود.
 */
export function canCreateCartShipment(detail, isPaid) {
    if (!isPaid || !detail?.cartId || detail.cancelledPostexShipment || !Array.isArray(detail?.items)) return false;
    if (detail.shipmentParcelSelection && detail.shipmentParcelSelection.state !== SHIPMENT_PARCEL_STATE.PENDING) return false;
    return detail.items.some((item) => {
        const isProduct = String(item?.itemType || item?.type || '').trim().toLowerCase() === 'product';
        if (!isProduct || !item.purchaseId) return false;
        const totalQty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
        const cancelledQty = Math.min(Number(item.cancelledQuantity) || 0, totalQty);
        const isActive = cancelledQty < totalQty;
        const isPreparing = !item.physicalDeliveryStatus || item.physicalDeliveryStatus === 'Preparing';
        const hasExistingShipment = Boolean(item.providerParcelId || item.trackingCode);
        return isActive && isPreparing && !hasExistingShipment;
    });
}

export const DELIVERY_LABELS = {
    NotStarted: 'شروع نشده',
    Pending: 'در انتظار تحویل',
    PartiallyDelivered: 'تحویل ناقص',
    Delivered: 'تحویل شده',
    Cancelled: 'لغو شده',
};

const fa = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('fa-IR'));

const RESOLUTION_LABELS = {
    DeliveryConfirmed: 'تحویل تأیید شد (ورود مجدد به تسویه)',
    ClosedWithoutSettlement: 'بدون تسویه بسته شد (حذف دائمی از تسویه)',
};

export function formatTime(d) {
    if (!d) return '—';
    try {
        return new Intl.DateTimeFormat('fa-IR', {
            year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
        }).format(new Date(d));
    } catch {
        return '—';
    }
}

const TONE_CLASS = {
    success: 'onlinePayBadgeSuccess',
    error: 'onlinePayBadgeFailed',
    warning: 'onlinePayBadgePending',
    info: 'onlinePayBadgePending',
    default: 'onlinePayBadgePending',
};

function ResultBadge({ result }) {
    if (!result) return null;
    return (
        <span className={styles[TONE_CLASS[result.tone] || TONE_CLASS.default]} data-result={result.key}>
            {result.label}
        </span>
    );
}

const TIMELINE_VISIBLE = 2;

/** آخرین رویدادها همیشه دیده می‌شوند؛ قدیمی‌ترها پشت دکمهٔ «نمایش بیشتر» می‌مانند */
export function Timeline({ events, visibleCount = TIMELINE_VISIBLE }) {
    const [showAll, setShowAll] = useState(false);
    const hiddenCount = Math.max(0, events.length - visibleCount);
    const visible = showAll ? events : events.slice(hiddenCount);
    return (
        <>
            <ol className={styles.timeline} aria-label="خط زمانی تلاش‌های خرید">
                {visible.map((ev, i) => (
                    <li key={`${ev.kind}-${i}`} className={`${styles.timeline__item} ${styles[`timeline__item--${ev.kind}`] || ''}`}>
                        <div className={styles.timeline__head}>
                            <strong>{ev.title}</strong>
                            <ResultBadge result={ev.result} />
                            <span className={styles.timeline__time}>{formatTime(ev.at)}</span>
                        </div>
                        {ev.clientReferenceCode && <PaymentReference value={ev.clientReferenceCode} label="کد پیگیری" />}
                        {ev.bankReferenceNumber && <PaymentReference value={ev.bankReferenceNumber} label="مرجع بانکی" />}
                        {ev.details?.length > 0 && (
                            <ul className={styles.timeline__details}>
                                {ev.details.map((d) => (
                                    <li key={d.label}>
                                        <span className={styles.expanded_field__label}>{d.label}: </span>
                                        <span>{d.isTime ? formatTime(d.value) : (DELIVERY_LABELS[d.value] || d.value)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </li>
                ))}
            </ol>
            {hiddenCount > 0 && (
                <button
                    type="button"
                    className={styles.moreLink}
                    onClick={() => setShowAll((v) => !v)}
                    aria-expanded={showAll}
                >
                    {showAll ? 'کمتر' : `موارد بیشتر (${fa(hiddenCount)})`}
                </button>
            )}
        </>
    );
}

/**
 * داده و بارگذاری جزئیات یک سفارش؛ بین پنل درون‌خطی و کشوی جزئیات مشترک است.
 * onPhysicalCancelled پس از هر بارگذاری (از جمله بعد از لغو) وضعیت «لغو کامل کالا» را خبر می‌دهد.
 */
export function useOrderTracking(order, { onSummary, onPhysicalCancelled } = {}) {
    const [state, setState] = useState({ loading: true, error: null, data: null });
    const [reloadState, setReloadState] = useState({ n: 0, keep: false });
    const pendingRef = useRef(null);
    const orderId = order.orderId || order.id;

    useEffect(() => {
        const controller = new AbortController();
        let mounted = true;
        const ticket = pendingRef.current;
        const sameOrder = Boolean(ticket && ticket.orderId === orderId);
        const keep = Boolean(sameOrder && ticket.keep && reloadState.n > 0);
        setState((prev) => ({
            loading: !(keep && prev.data),
            error: null,
            data: keep ? prev.data : null,
        }));
        const finish = (ok) => {
            if (ticket && pendingRef.current === ticket) ticket.resolve(Boolean(ok));
        };
        fetchOrderTracking(orderId, { signal: controller.signal, force: reloadState.n > 0 })
            .then((data) => {
                if (!mounted) return;
                setState({ loading: false, error: null, data });
                if (onSummary) onSummary(data.attemptSummary || null);
                if (onPhysicalCancelled) {
                    const cancelled = isPhysicalFullyCancelled(data.order?.items);
                    if (cancelled !== Boolean(order.physicalCancelled)) onPhysicalCancelled(cancelled);
                }
                finish(true);
            })
            .catch((err) => {
                if (!mounted || err.name === 'AbortError') return;
                setState((prev) => (
                    keep && prev.data
                        ? { loading: false, error: null, data: prev.data }
                        : { loading: false, error: err.message || 'خطا در دریافت جزئیات سفارش', data: null }
                ));
                finish(false);
            });
        return () => {
            mounted = false;
            controller.abort();
        };
        // onSummary عمداً در وابستگی‌ها نیست: بارگذاری فقط به تغییر سفارش وابسته است
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [orderId, reloadState]);

    const reload = (options) => new Promise((resolve) => {
        const keep = Boolean(options && options.keepVisible);
        pendingRef.current = { resolve, orderId, keep };
        setReloadState((current) => ({ n: current.n + 1, keep }));
    });

    /** به‌روزرسانی محلی وضعیت ارسال یک قلم پس از ثبت در OrderDeliveryStatus */
    const setItemDeliveryStatus = (purchaseId, newStatus) => {
        setState((prev) => {
            if (!prev?.data?.order?.items) return prev;
            const updated = prev.data.order.items.map((it) =>
                it.purchaseId === purchaseId ? { ...it, physicalDeliveryStatus: newStatus } : it
            );
            return { ...prev, data: { ...prev.data, order: { ...prev.data.order, items: updated } } };
        });
    };

    return { state, reload, setItemDeliveryStatus };
}

export function OrderWarnings({ warnings }) {
    if (!warnings?.length) return null;
    return (
        <div className={styles.byemoneyWarningAlert} role="status">
            <ul style={{ margin: 0, paddingInlineStart: '1rem', listStyle: 'none' }}>
                {warnings.map((w) => (
                    <li key={w} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <AlertTriangle size={14} aria-hidden="true" />
                        <span>{w}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/**
 * فهرست اقلام با کنترل ارسال و لغو کالا (همان رفتار قبلی پنل).
 * @param {{ detail: object, isPaid: boolean, onReload: () => void,
 *   onItemStatus: (purchaseId: string, status: string) => void }} props
 */
function ResolutionDetails({
    testId, badgeText, badgeTone, note, resolvedAtUtc, resolvedByName, resolvedByExternalUserId,
}) {
    const actor = resolvedByName || resolvedByExternalUserId;
    return (
        <div className={styles.item_card__resolved} data-testid={testId}>
            <div className={styles.item_card__kv}>
                <span className={styles.item_card__kvLabel}>نتیجهٔ رسیدگی:</span>
                <span className={`${styles.item_card__badge} ${styles[`item_card__badge--${badgeTone}`]}`}>
                    {badgeText}
                </span>
            </div>
            {note && (
                <div className={styles.item_card__kv}>
                    <span className={styles.item_card__kvLabel}>یادداشت ادمین:</span>
                    <span className={styles.item_card__kvValue}>{note}</span>
                </div>
            )}
            <div className={styles.item_card__kv}>
                <span className={styles.item_card__kvLabel}>زمان رسیدگی:</span>
                <span className={styles.item_card__kvValue}>{formatTime(resolvedAtUtc)}</span>
            </div>
            {actor && (
                <div className={styles.item_card__kv}>
                    <span className={styles.item_card__kvLabel}>رسیدگی‌کننده:</span>
                    {resolvedByName ? (
                        <span className={styles.item_card__kvValue}>{resolvedByName}</span>
                    ) : (
                        <bdi className={styles.item_card__kvValue} dir="ltr">{resolvedByExternalUserId}</bdi>
                    )}
                </div>
            )}
        </div>
    );
}

export function OrderItemsList({
    detail, isPaid, shippingAddress = null, onReload, onShippingChanged, onItemStatus, onCarrierResolved, onCarrierAlertResolved,
    onRefundReload, onRefundRecorded, onPostexChanged,
}) {
    const [holdRefreshResult, setHoldRefreshResult] = useState(false);
    const [shipmentMessage, setShipmentMessage] = useState(null);
    useEffect(() => {
        setHoldRefreshResult(false);
        setShipmentMessage(null);
    }, [detail.orderId, detail.cartId]);
    if (!Array.isArray(detail.items) || detail.items.length === 0) {
        return <>
            <ShipmentFeedback message={shipmentMessage} />
            <p className={styles.expanded_empty}>اطلاعات اقلام در دسترس نیست.</p>
        </>;
    }
    const refreshShipping = onShippingChanged || onReload;
    const pendingPayment = firstCarrierPaymentPending(detail.items);
    const selection = detail.shipmentParcelSelection;
    const canCreateShipment = canCreateCartShipment(detail, isPaid);
    const activeProductCount = detail.items.filter((item) => {
        const isProduct = String(item?.itemType || item?.type || '').trim().toLowerCase() === 'product';
        if (!isProduct || !item.purchaseId) return false;
        const totalQty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
        const cancelledQty = Math.min(Number(item.cancelledQuantity) || 0, totalQty);
        return cancelledQty < totalQty;
    }).length;
    return (
        <div className={styles.items_list}>
            {canCreateShipment && (
                <div data-testid="cart-shipment-section">
                    <CartShipmentControl
                        key={detail.cartId}
                        cartId={detail.cartId}
                        suggestion={detail.shipmentParcelSuggestion}
                        selection={detail.shipmentParcelSelection}
                        shippingAddress={shippingAddress}
                        itemCount={activeProductCount}
                        onShipmentMessage={setShipmentMessage}
                        onShipmentCreated={() => {
                            if (typeof refreshShipping === 'function') refreshShipping();
                        }}
                    />
                </div>
            )}
            <ShipmentFeedback message={shipmentMessage} />
            {!canCreateShipment && selection && (
                <div className={styles.shipmentParcelSummary} data-testid="shipment-parcel-summary">
                    <span className={styles.shipmentParcelLabel}>
                        {selection.state === SHIPMENT_PARCEL_STATE.SUBMITTED ? 'مشخصات ثبت‌شده' : 'مشخصات درخواست ثبت (تأیید نشده)'}
                    </span>
                    <strong>سایز {fa(selection.boxTypeId)}، {fa(selection.totalWeightGrams)} گرم</strong>
                    {(selection.recommendedBoxTypeId !== selection.boxTypeId || selection.recommendedWeightGrams !== selection.totalWeightGrams) && (
                        <span className={styles.shipmentParcelLabel}>
                            پیشنهاد اولیه: سایز {fa(selection.recommendedBoxTypeId)}، {fa(selection.recommendedWeightGrams)} گرم
                        </span>
                    )}
                </div>
            )}
            <OrderDeliveryStatus
                detail={detail}
                isPaid={isPaid}
                onItemStatus={onItemStatus}
            />
            <OrderTrackingControl
                detail={detail}
                isPaid={isPaid}
                onApplied={() => {
                    if (typeof refreshShipping === 'function') refreshShipping();
                }}
            />
            {(pendingPayment || holdRefreshResult) && (
                <ShipmentRefreshControl
                    purchaseId={pendingPayment?.purchaseId || null}
                    onRefreshed={() => {
                        setHoldRefreshResult(true);
                        if (typeof refreshShipping === 'function') refreshShipping();
                    }}
                />
            )}
            <PostexResetControl
                key={detail.cartId}
                detail={detail}
                isPaid={isPaid}
                onApplied={(action) => {
                    if (typeof onPostexChanged === 'function') {
                        onPostexChanged(action);
                    } else if (typeof refreshShipping === 'function') {
                        refreshShipping();
                    }
                }}
            />
            {detail.items.map((item, idx) => {
                const isProduct = String(item?.itemType || item?.type || '').trim().toLowerCase() === 'product';
                const isShippedOrDelivered = item.physicalDeliveryStatus === 'Shipped' || item.physicalDeliveryStatus === 'Delivered';
                const totalQty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
                const cancelledQty = Math.min(Number(item.cancelledQuantity) || 0, totalQty);
                const remainingQty = totalQty - cancelledQty;
                const refundedRegular = Number(item.refundedRegularInNoor) || 0;
                const refundedGift = Number(item.refundedGiftInNoor) || 0;
                const refundedTotal = refundedRegular + refundedGift;
                const fullyCancelled = isProduct && cancelledQty >= totalQty;
                const partlyCancelled = isProduct && cancelledQty > 0 && !fullyCancelled;
                const canCancel = isProduct && isPaid && Boolean(item.purchaseId)
                    && !fullyCancelled && !isShippedOrDelivered;
                const returnUnresolved = isProduct && item.carrierReturnedAtUtc && !item.carrierReturnResolution;
                const alertUnresolved = isProduct && hasPendingCarrierAlert(item);
                const alertStatus = isProduct ? carrierAlertStatusOf([item]) : 'None';
                const hasCarrierPaymentPending = isProduct && carrierPaymentPendingSince(item);
                const hasManualDeliveryLabel = isProduct && !(isPaid && item.purchaseId) && item.physicalDeliveryStatus;
                const hasDetails = fullyCancelled
                    || partlyCancelled
                    || hasCarrierPaymentPending
                    || (isProduct && (item.carrierReturnedAtUtc || item.carrierAlertCode != null || item.providerParcelId))
                    || hasManualDeliveryLabel;

                return (
                    <div
                        key={`${item.externalItemId || item.purchaseId || idx}`}
                        className={`${styles.item_card} ${fullyCancelled ? styles['item_card--cancelled'] : ''}`}
                        data-cancelled={fullyCancelled ? 'full' : partlyCancelled ? 'partial' : undefined}
                    >
                        <div className={styles.item_card__main}>
                            <span className={styles.item_card__icon}>
                                {isProduct ? <Package size={18} aria-hidden="true" /> : <BookOpen size={18} aria-hidden="true" />}
                            </span>
                            <div className={styles.item_card__info}>
                                <span className={styles.item_card__title}>{item.title || (isProduct ? 'کالا' : 'دوره آموزشی')}</span>
                                <span className={styles.item_card__type}>{isProduct ? 'کالای فیزیکی' : 'دوره آموزشی'}</span>
                                {item.quantity > 1 && (
                                    <span className={styles.item_card__meta}>
                                        تعداد: {fa(item.quantity)}
                                        {item.priceInNoor != null && ` (قیمت واحد: ${fa(item.priceInNoor)} نور)`}
                                    </span>
                                )}
                            </div>
                            <span className={`${styles.item_card__price} ${fullyCancelled ? styles['item_card__price--struck'] : ''}`}>
                                {fa(item.finalAmountInNoor ?? item.priceInNoor)} نور
                            </span>
                        </div>

                        {hasDetails && (
                            <div className={styles.item_card__details}>
                                {fullyCancelled && (
                                    <span className={`${styles.item_card__badge} ${styles['item_card__badge--danger']}`} data-testid="item-cancelled-badge">
                                        <Ban size={13} aria-hidden="true" /> این کالا لغو شده است{totalQty > 1 ? ` (${fa(cancelledQty)} از ${fa(totalQty)} عدد)` : ''}
                                    </span>
                                )}
                                {partlyCancelled && (
                                    <span className={`${styles.item_card__badge} ${styles['item_card__badge--warning']}`} data-testid="item-cancelled-badge">
                                        <AlertTriangle size={13} aria-hidden="true" /> {fa(cancelledQty)} از {fa(totalQty)} عدد لغو شده — {fa(remainingQty)} عدد باقی‌مانده
                                    </span>
                                )}
                                {(fullyCancelled || partlyCancelled) && refundedTotal > 0 && (
                                    <div className={styles.item_card__kv} data-testid="item-refunded">
                                        <span className={styles.item_card__kvLabel}>مبلغ برگشتی لغو:</span>
                                        <span className={styles.item_card__kvValue}>
                                            {fa(refundedRegular)} نور عادی
                                            {refundedGift > 0 && ` و ${fa(refundedGift)} نور هدیه`}
                                        </span>
                                    </div>
                                )}
                                {hasCarrierPaymentPending && (
                                    <span className={`${styles.item_card__badge} ${styles['item_card__badge--warning']}`} data-testid="carrier-payment-pending-badge">
                                        کرایهٔ واسط پستی پرداخت نشده
                                    </span>
                                )}
                                {isProduct && item.providerParcelId && (
                                    <div className={styles.item_card__kv} data-testid="provider-parcel-id">
                                        <span className={styles.item_card__kvLabel}>شناسهٔ مرسوله:</span>
                                        <bdi className={styles.item_card__kvValue} dir="ltr">{item.providerParcelId}</bdi>
                                    </div>
                                )}
                                {hasManualDeliveryLabel && (
                                    <div className={styles.item_card__kv}>
                                        <span className={styles.item_card__kvLabel}>وضعیت ارسال:</span>
                                        <span className={styles.item_card__kvValue}>{getPhysicalDeliveryLabel(item.physicalDeliveryStatus)}</span>
                                    </div>
                                )}
                                {isProduct && item.carrierReturnedAtUtc && (
                                    <div className={styles.item_card__section}>
                                        <div className={styles.item_card__sectionHeader}>
                                            <span className={styles.item_card__sectionTitle}>مرسولهٔ برگشتی</span>
                                            <span className={`${styles.item_card__badge} ${styles['item_card__badge--warning']}`} data-testid="carrier-return-badge">
                                                برگشتی واسط پستی — {formatTime(item.carrierReturnedAtUtc)}
                                            </span>
                                        </div>
                                        {item.carrierReturnResolution && (
                                            <ResolutionDetails
                                                testId="carrier-return-resolved"
                                                badgeText={RESOLUTION_LABELS[item.carrierReturnResolution] || item.carrierReturnResolution}
                                                badgeTone={item.carrierReturnResolution === 'DeliveryConfirmed' ? 'info' : 'neutral'}
                                                note={item.carrierReturnResolutionNote}
                                                resolvedAtUtc={item.carrierReturnResolvedAtUtc}
                                                resolvedByName={item.carrierReturnResolvedByName}
                                                resolvedByExternalUserId={item.carrierReturnResolvedByExternalUserId}
                                            />
                                        )}
                                    </div>
                                )}
                                {isProduct && item.carrierAlertCode != null && (
                                    <div className={styles.item_card__section}>
                                        <div className={styles.item_card__sectionHeader}>
                                            <span className={styles.item_card__sectionTitle}>هشدار مرسوله</span>
                                            <span
                                                className={`${styles.item_card__badge} ${alertUnresolved ? styles['item_card__badge--warning'] : styles['item_card__badge--neutral']}`}
                                                data-testid="carrier-alert-badge"
                                            >
                                                هشدار مرسوله — {CARRIER_ALERT_STATUS_LABELS[alertStatus] || 'ثبت‌شده'}
                                                {item.carrierAlertAtUtc ? ` (${formatTime(item.carrierAlertAtUtc)})` : ''}
                                            </span>
                                        </div>
                                        {item.carrierAlertResolution && (
                                            <ResolutionDetails
                                                testId="carrier-alert-resolved"
                                                badgeText={CARRIER_ALERT_STATUS_LABELS[alertStatus] || item.carrierAlertResolution}
                                                badgeTone={item.carrierAlertResolution === 'DeliveryConfirmed' ? 'info' : 'neutral'}
                                                note={item.carrierAlertResolutionNote}
                                                resolvedAtUtc={item.carrierAlertResolvedAtUtc}
                                                resolvedByName={item.carrierAlertResolvedByName}
                                                resolvedByExternalUserId={item.carrierAlertResolvedByExternalUserId}
                                            />
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {isProduct && isPaid && item.purchaseId && (returnUnresolved || alertUnresolved || canCancel) && (
                            <div className={styles.item_card__actions}>
                                {returnUnresolved && (
                                    <CarrierReturnResolveControl
                                        purchaseId={item.purchaseId}
                                        onResolved={(body) => {
                                            const nextItems = detail.items.map((it) => (
                                                it.purchaseId === item.purchaseId
                                                    ? {
                                                        ...it,
                                                        carrierReturnedAtUtc: body?.carrierReturnedAtUtc || it.carrierReturnedAtUtc,
                                                        carrierReturnResolution: body?.carrierReturnResolution || null,
                                                        physicalDeliveryStatus: body?.deliveryStatus || it.physicalDeliveryStatus,
                                                    }
                                                    : it
                                            ));
                                            if (typeof onCarrierResolved === 'function') {
                                                onCarrierResolved(carrierReturnStatusOf(nextItems));
                                            }
                                        }}
                                    />
                                )}
                                {alertUnresolved && (
                                    <CarrierAlertResolveControl
                                        purchaseId={item.purchaseId}
                                        onResolved={(body) => {
                                            const nextItems = detail.items.map((it) => (
                                                it.purchaseId === item.purchaseId
                                                    ? {
                                                        ...it,
                                                        carrierAlertResolution: body?.carrierAlertResolution || null,
                                                        carrierAlertResolutionNote: body?.carrierAlertResolutionNote || null,
                                                        carrierAlertResolvedAtUtc: body?.carrierAlertResolvedAtUtc || null,
                                                        physicalDeliveryStatus: body?.deliveryStatus || it.physicalDeliveryStatus,
                                                    }
                                                    : it
                                            ));
                                            if (typeof onCarrierAlertResolved === 'function') {
                                                onCarrierAlertResolved(carrierAlertStatusOf(nextItems));
                                            } else if (typeof onReload === 'function') {
                                                onReload();
                                            }
                                        }}
                                    />
                                )}
                                {canCancel && (
                                    <PhysicalCancelFlow
                                        mode="admin"
                                        targetId={item.purchaseId}
                                        maxQuantity={remainingQty}
                                        onCancelled={onReload}
                                    />
                                )}
                            </div>
                        )}
                        {isProduct && item.purchaseId && (
                            <ClosedParcelRefundControl
                                purchaseId={item.purchaseId}
                                status={item.closedParcelRefundStatus}
                                amountInNoor={item.closedParcelRefundAmountInNoor}
                                refundedAtUtc={item.closedParcelRefundedAtUtc}
                                reason={item.closedParcelRefundReason}
                                onReload={onRefundReload}
                                onRecorded={onRefundRecorded}
                            />
                        )}
                    </div>
                );
            })}
        </div>
    );
}

/**
 * @param {{ order: object, onSummary?: (summary: object|null) => void, onPhysicalCancelled?: (cancelled: boolean) => void }} props
 * onPhysicalCancelled پس از هر بارگذاری (از جمله بعد از لغو) وضعیت «لغو کامل کالا» را به گرید خبر می‌دهد.
 */
export default function ByeMoneyOrderPanel({ order, onSummary, onPhysicalCancelled, onRestockCleared }) {
    const { state, reload, setItemDeliveryStatus } = useOrderTracking(order, { onSummary, onPhysicalCancelled });

    if (state.loading) {
        return <p className={styles.expanded_empty}>در حال دریافت اقلام و خط زمانی سفارش...</p>;
    }
    if (state.error || !state.data) {
        return (
            <div className={`${styles.expanded_section}`} role="alert">
                <p className={styles.expanded_empty} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>{state.error || 'جزئیات سفارش در دسترس نیست.'}</span>
                </p>
                <AdminButton variant="default" onClick={reload}>
                    تلاش مجدد
                </AdminButton>
            </div>
        );
    }

    const { order: detail, timeline, warnings = [], receipt, shippingAddress, shippingOrigin } = state.data;
    const originName = shippingOriginText(shippingOrigin);
    const isPaid = canShowReceipt(detail);
    const alertStatus = carrierAlertStatusOf(detail.items);

    return (
        <>
            <OrderWarnings warnings={warnings} />

            {detail.cartId && (
                <PendingRestockNotice cartId={detail.cartId} items={detail.items} onCleared={onRestockCleared} />
            )}

            <div className={`${styles.expanded_section} ${styles.expanded_section_online}`}>
                <h4 className={styles.expanded_section__title} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ReceiptText size={16} aria-hidden="true" /> خلاصهٔ سفارش
                </h4>
                <div className={styles.onlinePayDetails}>
                    <div className={styles.expanded_field}>
                        <span className={styles.expanded_field__label}>شناسهٔ سفارش</span>
                        <span className={styles.expanded_field__value} dir="ltr">{detail.orderId}</span>
                    </div>
                    <div className={styles.summaryGrid}>
                    <div className={styles.expanded_field}>
                        <span className={styles.expanded_field__label}>وضعیت تحویل</span>
                        <span className={styles.expanded_field__value}>
                            {DELIVERY_LABELS[detail.deliveryStatus] || detail.deliveryStatus || '—'}
                        </span>
                    </div>
                    {alertStatus !== 'None' && (
                        <div className={styles.expanded_field} data-testid="carrier-alert-status">
                            <span className={styles.expanded_field__label}>هشدار مرسوله</span>
                            <span className={styles.expanded_field__value}>
                                {CARRIER_ALERT_STATUS_LABELS[alertStatus] || alertStatus}
                            </span>
                        </div>
                    )}
                    {!(isPaid && receipt) && (
                        <div className={styles.expanded_field}>
                            <span className={styles.expanded_field__label}>مبلغ نهایی</span>
                            <span className={styles.expanded_field__value}>{fa(detail.finalAmountInNoor)} نور</span>
                        </div>
                    )}
                    {isPaid && receipt && (
                        <div data-testid="order-receipt" className={styles.summaryContents}>
                            <div className={styles.expanded_field}>
                                <span className={styles.expanded_field__label}>زمان خرید</span>
                                <span className={styles.expanded_field__value}>{formatTime(receipt.purchasedAtUtc)}</span>
                            </div>
                            {receipt.couponCode && (
                                <div className={styles.expanded_field}>
                                    <span className={styles.expanded_field__label}>کد تخفیف</span>
                                    <span className={styles.expanded_field__value} dir="ltr">{receipt.couponCode}</span>
                                </div>
                            )}
                            {receipt.cartSummary && (
                                <>
                                    <div className={styles.expanded_field}>
                                        <span className={styles.expanded_field__label}>جمع قیمت اقلام</span>
                                        <span className={styles.expanded_field__value}>{fa(receipt.cartSummary.originalTotalInNoor)} نور</span>
                                    </div>
                                    {((receipt.cartSummary.itemDiscountInNoor || 0) + (receipt.cartSummary.couponDiscountInNoor || 0)) > 0 && (
                                        <div className={styles.expanded_field}>
                                            <span className={styles.expanded_field__label}>مجموع تخفیف</span>
                                            <span className={styles.expanded_field__value}>
                                                {fa((receipt.cartSummary.itemDiscountInNoor || 0) + (receipt.cartSummary.couponDiscountInNoor || 0))} نور
                                            </span>
                                        </div>
                                    )}
                                    {receipt.cartSummary.shippingAmountInNoor > 0 && (
                                        <div className={styles.expanded_field}>
                                            <span className={styles.expanded_field__label}>هزینهٔ ارسال و بسته‌بندی</span>
                                            <span className={styles.expanded_field__value}>{fa(receipt.cartSummary.shippingAmountInNoor)} نور</span>
                                        </div>
                                    )}
                                </>
                            )}
                            <div className={styles.expanded_field}>
                                <span className={styles.expanded_field__label}>مبلغ پرداختی قطعی</span>
                                <span className={styles.expanded_field__value}>{fa(receipt.finalAmountInNoor)} نور</span>
                            </div>
                        </div>
                    )}
                    </div>
                    <div>
                        <AdminButton variant="default" onClick={reload} title="دریافت دوباره از سرور">
                            تازه‌سازی
                        </AdminButton>
                    </div>
                </div>
            </div>

            <div className={styles.expanded_section}>
                <h4 className={styles.expanded_section__title} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ShoppingCart size={16} aria-hidden="true" /> اقلام سفارش
                </h4>
                <OrderItemsList
                    detail={detail}
                    isPaid={isPaid}
                    onReload={reload}
                    onShippingChanged={() => reload({ keepVisible: true })}
                    onItemStatus={setItemDeliveryStatus}
                    onCarrierResolved={() => reload()}
                    onCarrierAlertResolved={() => reload()}
                />
            </div>

            {shippingAddress && (
                <div className={styles.expanded_section} data-testid="shipping-address">
                    <h4 className={styles.expanded_section__title} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <MapPin size={16} aria-hidden="true" /> آدرس تحویل
                    </h4>
                    <p>{shippingAddress.recipientName} — {shippingAddress.recipientPhone}</p>
                    <p>
                        {[shippingAddress.province, shippingAddress.city, shippingAddress.fullAddress].filter(Boolean).join('، ')}
                        {shippingAddress.postalCode ? ` — کد پستی: ${shippingAddress.postalCode}` : ''}
                    </p>
                    {originName && <p data-testid="shipping-origin">مبدأ ارسال: {originName}</p>}
                </div>
            )}

            <div className={styles.expanded_section}>
                <h4 className={styles.expanded_section__title}>⏱️ خط زمانی تلاش‌های خرید</h4>
                <Timeline events={timeline} />
            </div>
        </>
    );
}
