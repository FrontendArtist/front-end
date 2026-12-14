'use client';

/**
 * نمای جزئیات سفارش بای‌مانی برای کاربر (FE-ORDER-01).
 * ترتیب: خلاصه (وضعیت + مبلغ) ← اقلام ← ارسال کالا ← تلاش‌های پرداخت.
 * هر مقدار فقط یک‌بار می‌آید: مبلغ نهایی و تاریخ ثبت در خلاصه، وضعیت هر قلم کنار همان قلم.
 */

import { useState, useEffect } from 'react';
import Link from 'next/link';
import PhysicalCancelFlow from '@/components/physicalCancel/PhysicalCancelFlow';
import { useOrdersStore } from '@/store/useOrdersStore';
import { isGuid, sumRefunds, CANCEL_OUTCOME_LABELS } from '@/lib/physicalCancel';
import { getPhysicalDeliveryLabel } from '@/lib/physicalDelivery';
import {
    formatNoor, formatOrderDate, getAmountRows, getByeMoneyOrderView, getOrderNumber,
    getPaidAt, getPaymentRefCode, getPhysicalSteps, getTrackingHref, carrierReturnBlocksConfirmation,
    getItemCarrierReturnStatus, CARRIER_RETURN_CONFIRM_BLOCKED_MESSAGE, getTopUpStatusMeta, isPhysicalItemFullyCancelled,
} from '@/lib/byeMoneyOrderView';
import { shippingOriginText } from '@/lib/shippingOrigin';
import { buyerFacingText } from '@/lib/buyerFacingText';
import styles from './ByeMoneyOrderView.module.scss';

function CopyButton({ text, label }) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(String(text));
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            // کلیپ‌بورد در دسترس نیست؛ کاربر می‌تواند متن را دستی کپی کند
        }
    };
    return (
        <button type="button" className={`${styles.copyBtn} ${copied ? styles.copied : ''}`} onClick={copy} aria-label={`کپی ${label}`}>
            {copied ? 'کپی شد ✓' : 'کپی'}
        </button>
    );
}

const CourseIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M2 3h6a4 4 0 014 4v14a3 3 0 00-3-3H2z" />
        <path d="M22 3h-6a4 4 0 00-4 4v14a3 3 0 013-3h7z" />
    </svg>
);

const ProductIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" />
        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
        <line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
);

function ItemRow({ item, view, showItemPhysicalStatus }) {
    const rawType = String(item?.itemType || item?.type || '').trim().toLowerCase().replace(/_/g, '');
    const isProduct = rawType === 'product' || item?.__component === 'order.product-order-item';
    const isChapter = !isProduct && (rawType === 'chapter' || rawType === 'coursechapter');
    const cancelledQty = Number(item.cancelledQuantity) || 0;
    const qty = Number(item.quantity) || 1;
    const fullyCancelled = isProduct && (view.physicalCancelled || cancelledQty >= qty);
    const partlyCancelled = isProduct && !fullyCancelled && cancelledQty > 0;
    const refundedRegular = Number(item.refundedRegularInNoor) || 0;
    const refundedGift = Number(item.refundedGiftInNoor) || 0;
    const refundParts = [];
    if (refundedRegular > 0) refundParts.push(formatNoor(refundedRegular));
    if (refundedGift > 0) refundParts.push(`${formatNoor(refundedGift)} هدیه`);
    const typeLabel = isProduct ? 'کالای فیزیکی' : isChapter ? 'فصل' : 'دوره آموزشی';
    const physicalLabel = getPhysicalDeliveryLabel(item.physicalDeliveryStatus);
    const itemReturnStatus = isProduct ? getItemCarrierReturnStatus(item) : 'None';
    const itemReturnBadge = itemReturnStatus === 'PendingReview'
        ? { label: 'برگشت‌خورده', cls: styles.warning }
        : itemReturnStatus === 'ClosedWithoutSettlement'
            ? { label: 'تحویل ناموفق', cls: styles.danger }
            : null;
    const trackingHref = isProduct ? getTrackingHref(item) : null;
    const closedRefunded = isProduct && item.closedParcelRefundStatus === 'Refunded';
    const closedRefundAmount = Number(item.closedParcelRefundAmountInNoor);
    const closedRefundAmountText = Number.isFinite(closedRefundAmount) ? formatNoor(closedRefundAmount) : null;
    const closedRefundedAt = closedRefunded ? formatOrderDate(item.closedParcelRefundedAtUtc) : null;
    const itemPriceText = item.price == null
        ? '—'
        : Number(item.price) === 0
            ? 'رایگان'
            : formatNoor(item.price);

    const hasRefundInfo = (fullyCancelled || partlyCancelled) && refundParts.length > 0;
    const hasDeliveryBadge = isProduct && !fullyCancelled && !itemReturnBadge && showItemPhysicalStatus && physicalLabel;
    const hasCourseStatus = !isProduct && view.isPaid && item.deliveryStatus;
    const hasStatusRow = Boolean(
        fullyCancelled
        || partlyCancelled
        || hasRefundInfo
        || closedRefunded
        || (isProduct && !fullyCancelled && itemReturnBadge)
        || hasDeliveryBadge
        || hasCourseStatus
    );
    const hasTracking = isProduct && Boolean(item.trackingCode || trackingHref);

    return (
        <li className={styles.item}>
            <span className={styles.itemIcon}>{isProduct ? <ProductIcon /> : <CourseIcon />}</span>
            <div className={styles.itemMain}>
                <span className={styles.itemTitle}>{item.title || '—'}</span>
                <div className={styles.itemMeta}>
                    <span className={styles.tag}>{typeLabel}</span>
                    {isProduct && qty > 1 && item.unitPrice != null && (
                        <span className={styles.itemHint}>{qty.toLocaleString('fa-IR')} × {formatNoor(item.unitPrice)}</span>
                    )}
                </div>
            </div>
            {(hasStatusRow || hasTracking) && (
                <div className={styles.itemDetails}>
                    {hasStatusRow && (
                        <div className={styles.itemTags}>
                            {fullyCancelled && (
                                <span className={`${styles.pill} ${styles.danger}`} data-testid="physical-item-cancelled">لغو شد</span>
                            )}
                            {partlyCancelled && (
                                <span className={`${styles.pill} ${styles.warning}`}>
                                    {cancelledQty.toLocaleString('fa-IR')} از {qty.toLocaleString('fa-IR')} عدد لغو شد
                                </span>
                            )}
                            {hasRefundInfo && (
                                <span className={styles.itemHint} data-testid="physical-item-refunded">
                                    برگشتی: {refundParts.join(' + ')}
                                </span>
                            )}
                            {closedRefunded && (
                                <span className={styles.itemHint} data-testid="closed-parcel-refund">
                                    برگشت نور
                                    {closedRefundAmountText && <>: {closedRefundAmountText}</>}
                                    {closedRefundedAt && <> — {closedRefundedAt}</>}
                                </span>
                            )}
                            {isProduct && !fullyCancelled && itemReturnBadge && (
                                <span className={`${styles.pill} ${itemReturnBadge.cls}`} data-testid="physical-return-badge">
                                    {itemReturnBadge.label}
                                </span>
                            )}
                            {hasDeliveryBadge && (
                                <span className={`${styles.pill} ${item.physicalDeliveryStatus === 'Delivered' ? styles.success : styles.info}`} data-testid="physical-delivery-status">
                                    {physicalLabel}
                                </span>
                            )}
                            {hasCourseStatus && (
                                <span className={`${styles.pill} ${item.deliveryStatus === 'Delivered' ? styles.success : styles.warning}`} data-testid="course-delivery-status">
                                    {item.deliveryStatus === 'Delivered' ? 'فعال شد' : 'در حال فعال‌سازی'}
                                </span>
                            )}
                        </div>
                    )}
                    {hasTracking && (
                        <div className={styles.trackingCode} data-testid="physical-tracking-code">
                            {item.trackingCode && (
                                <span className={styles.trackingRow}>
                                    <span className={styles.trackingLabel}>کد رهگیری:</span>
                                    <bdi dir="ltr" className={styles.trackingNumber}>{item.trackingCode}</bdi>
                                    <CopyButton text={item.trackingCode} label="کد رهگیری" />
                                </span>
                            )}
                            {trackingHref && (
                                <a
                                    href={trackingHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.trackingLink}
                                    data-testid="physical-tracking-link"
                                >
                                    پیگیری مرسوله
                                </a>
                            )}
                            {item.shippedAtUtc && (
                                <span className={styles.itemHint} data-testid="physical-shipped-at">
                                    ارسال: {formatOrderDate(item.shippedAtUtc)}
                                </span>
                            )}
                        </div>
                    )}
                </div>
            )}
            <span className={`${styles.itemPrice} ${fullyCancelled ? styles.struck : ''}`}>{itemPriceText}</span>
        </li>
    );
}

function Progress({ state, carrierReturnStatus }) {
    const steps = getPhysicalSteps(state, carrierReturnStatus);
    if (!steps) return null;
    return (
        <ol className={styles.progress} data-testid="physical-progress" aria-label="مراحل ارسال کالا">
            {steps.map((step) => (
                <li
                    key={step.label}
                    className={`${styles.step} ${step.done ? styles.stepDone : ''} ${step.current ? styles.stepCurrent : ''} ${step.warning ? styles.stepWarning : ''} ${step.stopped ? styles.stepStopped : ''}`}
                    aria-current={step.current ? 'step' : undefined}
                >
                    <span className={styles.stepDot} aria-hidden>{step.done ? '✓' : step.warning ? '!' : step.stopped ? '✕' : ''}</span>
                    <span className={styles.stepLabel}>{step.label}</span>
                </li>
            ))}
        </ol>
    );
}

export default function ByeMoneyOrderView({ order, onOrderChanged }) {
    const [cancelResult, setCancelResult] = useState(null);
    const [confirming, setConfirming] = useState(false);
    const [confirmMessage, setConfirmMessage] = useState(null);
    const [confirmedNow, setConfirmedNow] = useState(false);

    const currentOrderKey = order?.orderId || order?.id || null;
    useEffect(() => {
        setCancelResult(null);
        setConfirming(false);
        setConfirmMessage(null);
        setConfirmedNow(false);
    }, [currentOrderKey]);

    const items = Array.isArray(order.items) ? order.items : [];
    const address = order.shippingAddress;
    const originName = shippingOriginText(order.shippingOrigin);
    const view = getByeMoneyOrderView(order, { cancelledNow: Boolean(cancelResult) });
    const { physicalItems } = view;
    const activePhysicalItems = physicalItems.filter((i) => !isPhysicalItemFullyCancelled(i));
    const number = getOrderNumber(order);
    const created = formatOrderDate(order.createdAt);
    const paidAt = view.isPaid ? getPaidAt(order) : null;
    const refCode = getPaymentRefCode(order);
    const amountRows = getAmountRows(order);
    const refunds = sumRefunds(cancelResult);

    const shippingRegular = Number(order.shippingRegularRefundInNoor) || 0;
    const shippingGift = Number(order.shippingGiftRefundInNoor) || 0;
    const persistedRegular = physicalItems.reduce((s, i) => s + (Number(i.refundedRegularInNoor) || 0), 0) + shippingRegular;
    const persistedGift = physicalItems.reduce((s, i) => s + (Number(i.refundedGiftInNoor) || 0), 0) + shippingGift;
    const displayRefunds = cancelResult
        ? {
            regular: refunds.regular,
            gift: refunds.gift,
            shippingRegular: Number(cancelResult.shippingRegularRefundInNoor) || 0,
            shippingGift: Number(cancelResult.shippingGiftRefundInNoor) || 0,
        }
        : {
            regular: persistedRegular,
            gift: persistedGift,
            shippingRegular,
            shippingGift,
        };
    const totalShippingRefund = displayRefunds.shippingRegular + displayRefunds.shippingGift;

    const physicalCartId = String(order.cartId || order.orderId || '').replace(/^cart:/, '');
    const canCancel = view.isPaid && !view.physicalCancelled && isGuid(physicalCartId)
        && activePhysicalItems.length > 0 && activePhysicalItems.every((i) => i.physicalDeliveryStatus === 'Preparing');

    // اگر وضعیت همهٔ کالاهای فعال (تحویل و برگشت) یکی است، نوار پیشرفت نشان داده می‌شود؛ در حالت ترکیبی وضعیت از ردیف قلم‌ها خوانده می‌شود
    const uniformPhysical = new Set(activePhysicalItems.map((i) => i.physicalDeliveryStatus)).size <= 1;
    const uniformReturn = !view.hasMixedReturnStates;
    const showProgress = view.isPaid && !view.physicalCancelled && uniformPhysical && uniformReturn;
    const showItemPhysicalStatus = view.isPaid && (!uniformPhysical || !uniformReturn);

    const topUps = Array.isArray(order.topUps) ? order.topUps : [];
    const showMyCourses = view.isPaid && view.hasCourse;

    // تأیید دریافت خریدار: قلم ارسال‌شدهٔ برگشتیِ حل‌نشده یا بسته‌شده بدون تسویه قابل تأیید نیست.
    const isRemainingShipped = (item) =>
        item.physicalDeliveryStatus === 'Shipped' &&
        (Number(item.cancelledQuantity) || 0) < (Number(item.quantity) || 1);
    const carrierReturnBlocksConfirm = (item) => carrierReturnBlocksConfirmation(item);
    const shippedProductItems = physicalItems.filter(isRemainingShipped);
    const blockedShippedItems = shippedProductItems.filter(carrierReturnBlocksConfirm);
    const confirmableShippedItems = shippedProductItems.filter((item) => !carrierReturnBlocksConfirm(item));
    const canConfirmDelivery = view.isPaid && !confirmedNow && confirmableShippedItems.length > 0;
    const hasUnresolvedCarrierReturn = view.carrierReturnStatus === 'PendingReview';
    const hasClosedCarrierReturn = view.carrierReturnStatus === 'ClosedWithoutSettlement';
    const carrierReviewNoticeText = hasUnresolvedCarrierReturn
        ? (view.hasMixedReturnStates
            ? 'بخشی از مرسوله‌های این سفارش از سوی پست برگشت اعلام شده است. برای پیگیری با '
            : 'مرسوله از سوی پست برگشت اعلام شده است. برای پیگیری با ')
        : hasClosedCarrierReturn
            ? (view.hasMixedReturnStates
                ? 'پروندهٔ بخشی از مرسوله‌های برگشتی این سفارش بدون تحویل بسته شده است. برای اطلاعات بیشتر با '
                : 'پروندهٔ مرسولهٔ برگشتی بدون تحویل بسته شده است. برای اطلاعات بیشتر با ')
            : null;
    const showCarrierReviewNote = view.isPaid && Boolean(carrierReviewNoticeText);

    const hasShippingContent = Boolean(
        showProgress ||
        address ||
        originName ||
        view.physicalCancelled ||
        showCarrierReviewNote ||
        canConfirmDelivery ||
        confirmMessage ||
        canCancel
    );

    const handleCancelled = async (res) => {
        setCancelResult(res);
        useOrdersStore.getState().invalidateOrders();
        if (typeof onOrderChanged === 'function') {
            await onOrderChanged();
        }
    };

    const confirmDelivery = async () => {
        if (confirming) return;
        setConfirming(true);
        setConfirmMessage(null);
        try {
            const orderId = order.orderId || order.id;
            const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/confirm-delivery`, { method: 'POST' });
            const json = await res.json().catch(() => ({}));
            if (res.ok) {
                const confirmedCount = Number(json?.data?.confirmedCount ?? json?.confirmedCount ?? 0);
                const partial = confirmedCount > 0 && confirmedCount < shippedProductItems.length;
                setConfirmedNow(true);
                setConfirmMessage({
                    ok: true,
                    text: partial
                        ? `دریافت ${confirmedCount.toLocaleString('fa-IR')} قلم ثبت شد؛ قلم برگشتی در این تأیید نبوده است.`
                        : 'دریافت کالا ثبت شد.',
                });
                useOrdersStore.getState().invalidateOrders();
                if (typeof onOrderChanged === 'function') {
                    await onOrderChanged();
                }
            } else if (res.status === 409) {
                setConfirmMessage({ ok: false, conflict: true, text: CARRIER_RETURN_CONFIRM_BLOCKED_MESSAGE });
            } else {
                setConfirmMessage({ ok: false, text: json?.error || 'ثبت تأیید دریافت ناموفق بود.' });
            }
        } catch {
            setConfirmMessage({ ok: false, text: 'خطا در ارتباط با سرور.' });
        } finally {
            setConfirming(false);
        }
    };

    return (
        <>
            {/* ─── خلاصه: وضعیت و مبلغ ─── */}
            <section className={`${styles.card} ${styles.summary} ${styles[`tone_${view.tone}`]}`} data-testid="order-summary">
                <div className={styles.summaryHead}>
                    <h1 className={styles.orderNumber}>
                        سفارش <span dir="ltr" data-testid="order-number">#{number.short}</span>
                    </h1>
                    {number.full && <CopyButton text={number.full} label="شمارهٔ سفارش" />}
                </div>

                <div className={styles.summaryMain}>
                    <div className={styles.statusBlock}>
                        <div className={styles.statusBadges}>
                            <span className={`${styles.statusBadge} ${styles[view.tone]}`} data-testid="order-status-badge">{view.title}</span>
                            {view.returnBadge && (
                                <span className={`${styles.statusBadge} ${styles[view.returnBadge.tone]}`} data-testid="order-return-badge">
                                    {view.returnBadge.label}
                                </span>
                            )}
                        </div>
                        {view.hint && <p className={styles.hint} data-testid="order-hint">{view.hint}</p>}
                    </div>
                    {order.totalPrice != null && (
                        <div className={styles.amountBlock}>
                            <span className={styles.amountLabel}>{view.amountLabel}</span>
                            <strong className={styles.amountValue} data-testid={view.unpaid ? 'payable-amount' : 'paid-amount'}>
                                {Number(order.totalPrice) === 0 && !view.unpaid ? 'رایگان' : formatNoor(order.totalPrice)}
                            </strong>
                            {view.unpaid && !view.hideUnpaidNote && (
                                <span className={styles.amountNote} data-testid="unpaid-note">پرداخت‌شده: {formatNoor(0)}</span>
                            )}
                        </div>
                    )}
                </div>

                <dl className={styles.facts}>
                    {created && (<div><dt>تاریخ ثبت</dt><dd>{created}</dd></div>)}
                    {paidAt && (<div><dt>زمان پرداخت</dt><dd>{paidAt}</dd></div>)}
                    {refCode && (
                        <div data-testid="payment-ref-code">
                            <dt>کد پیگیری پرداخت</dt>
                            <dd><bdi dir="ltr">{refCode}</bdi><CopyButton text={refCode} label="کد پیگیری پرداخت" /></dd>
                        </div>
                    )}
                </dl>

                {amountRows.length > 0 && (
                    <div className={styles.breakdown} data-testid="amount-breakdown">
                        {amountRows.map((row) => (
                            <div key={row.key} className={styles.breakdownRow} data-testid={`${row.key}-row`}>
                                <span>{row.label}</span><span>{row.value}</span>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {/* ─── اقلام ─── */}
            {items.length > 0 && (
                <section className={styles.card} data-testid="receipt-box">
                    <h2 className={styles.cardTitle}>اقلام سفارش <span className={styles.count}>{items.length.toLocaleString('fa-IR')}</span></h2>
                    <ul className={styles.itemList}>
                        {items.map((item, idx) => (
                            <ItemRow key={item.purchaseId || item.id || idx} item={item} view={view} showItemPhysicalStatus={showItemPhysicalStatus} />
                        ))}
                    </ul>
                    {showMyCourses && (
                        <Link href="/profile/purchases" className={styles.linkBtn}>مشاهدهٔ دوره‌ها در بخش «خریدهای من» ←</Link>
                    )}
                </section>
            )}

            {/* ─── ارسال کالا ─── */}
            {view.hasProduct && hasShippingContent && (
                <section className={styles.card} data-testid="shipping-card">
                    <h2 className={styles.cardTitle}>ارسال کالا</h2>

                    {showProgress && <Progress state={view.physicalState} carrierReturnStatus={view.carrierReturnStatus} />}

                    {address && (
                        <dl className={styles.address} data-testid="shipping-address">
                            <div><dt>گیرنده</dt><dd>{address.recipientName}</dd></div>
                            <div><dt>تلفن</dt><dd dir="ltr">{address.recipientPhone}</dd></div>
                            <div><dt>نشانی</dt><dd>{[address.province, address.city, address.fullAddress].filter(Boolean).join(" - ")}</dd></div>
                            {address.postalCode && <div><dt>کد پستی</dt><dd dir="ltr">{address.postalCode}</dd></div>}
                        </dl>
                    )}

                    {originName && (
                        <dl className={styles.address} data-testid="shipping-origin">
                            <div><dt>مبدأ ارسال</dt><dd>{originName}</dd></div>
                        </dl>
                    )}

                    {view.physicalCancelled && (
                        <div role="status" data-testid="physical-cancelled-notice" className={styles.notice}>
                            <strong>
                                {cancelResult
                                    ? (CANCEL_OUTCOME_LABELS[cancelResult.outcome] || 'بخش کالای سفارش لغو شد')
                                    : 'بخش کالای این سفارش لغو شده است'}
                            </strong>
                            {(displayRefunds.regular > 0 || displayRefunds.gift > 0) && (
                                <ul className={styles.refunds} data-testid="cancelled-refunds">
                                    {displayRefunds.regular > 0 && <li>نور عادی برگشتی: <strong>{displayRefunds.regular.toLocaleString('fa-IR')}</strong></li>}
                                    {displayRefunds.gift > 0 && <li>نور هدیهٔ برگشتی: <strong>{displayRefunds.gift.toLocaleString('fa-IR')}</strong></li>}
                                    {totalShippingRefund > 0 && <li>شامل برگشت هزینهٔ ارسال: <strong>{formatNoor(totalShippingRefund)}</strong></li>}
                                </ul>
                            )}
                        </div>
                    )}

                    {showCarrierReviewNote && (
                        <p className={`${styles.notice} ${styles.noticeCalm}`} role="status" data-testid="carrier-return-review-note">
                            {carrierReviewNoticeText}
                            <Link href="/contact" className={styles.trackingLink}>پشتیبانی</Link>{' '}
                            تماس بگیرید.
                        </p>
                    )}

                    {canConfirmDelivery && (
                        <div className={styles.deliveryConfirm} data-testid="confirm-delivery-box">
                            <p className={styles.deliveryHint}>
                                مرسوله را دریافت کرده‌اید؟ با تأیید شما همهٔ اقلام ارسال‌شدهٔ قابل تأیید این سفارش «تحویل‌شده» ثبت می‌شوند.
                            </p>
                            <button
                                type="button"
                                data-testid="confirm-delivery-btn"
                                className={styles.confirmBtn}
                                onClick={confirmDelivery}
                                disabled={confirming}
                            >
                                {confirming ? 'در حال ثبت...' : 'کالا را دریافت کردم'}
                            </button>
                        </div>
                    )}

                    {confirmMessage && (
                        <p
                            role={confirmMessage.ok ? 'status' : 'alert'}
                            className={`${styles.notice} ${confirmMessage.ok ? styles.noticeOk : styles.noticeError}`}
                            data-testid="confirm-delivery-message"
                        >
                            {buyerFacingText(confirmMessage.text)}
                        </p>
                    )}

                    {canCancel && (
                        <div className={styles.actions}>
                            <PhysicalCancelFlow mode="user" targetId={physicalCartId} onCancelled={handleCancelled} />
                        </div>
                    )}
                </section>
            )}

            {/* ─── تلاش‌های پرداخت (فقط پرداخت‌نشده) ─── */}
            {!view.isPaid && topUps.length > 0 && (
                <section className={styles.card} data-testid="top-ups-section">
                    <h2 className={styles.cardTitle}>تلاش‌های پرداخت <span className={styles.count}>{topUps.length.toLocaleString('fa-IR')}</span></h2>
                    <ul className={styles.attempts}>
                        {topUps.map((t, idx) => {
                            const { tone, label } = getTopUpStatusMeta(t.status);
                            return (
                                <li key={t.topUpRequestId || idx} className={styles.attempt}>
                                    <div className={styles.attemptInfo}>
                                        <bdi dir="ltr">{t.clientReferenceCode || t.topUpRequestId}</bdi>
                                        <span className={styles.itemHint}>{formatOrderDate(t.createdAtUtc)}</span>
                                    </div>
                                    <span>{formatNoor(t.amountNoor)}</span>
                                    <span className={`${styles.pill} ${styles[tone]}`}>{label}</span>
                                </li>
                            );
                        })}
                    </ul>
                    <p className={styles.footnote}>تأیید شارژ فقط اعتبار کیف نور را بالا می‌برد؛ وضعیت خرید در بالای صفحه است.</p>
                </section>
            )}
        </>
    );
}
