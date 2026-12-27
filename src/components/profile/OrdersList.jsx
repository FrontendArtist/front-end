'use client';

import { Fragment, useEffect } from 'react';
import Link from 'next/link';
import { Layers } from 'lucide-react';
import PriceWithHint from '@/components/ui/PriceWithHint/PriceWithHint';
import StatusMessage from '@/components/ui/StatusMessage/StatusMessage';
import { useAccountOrders } from '@/hooks/useAccountOrders';
import { formatPriceWithCurrency } from '@/lib/formatters';
import { groupSharedCheckoutOrders } from '@/lib/sharedCheckoutOrders';
import styles from './OrdersList.module.scss';

export default function OrdersList({ limit }) {
    const { orders, isLoading, error, fetchOrders, hasFetched, byemoneyWarning } = useAccountOrders();

    useEffect(() => {
        if (!hasFetched) {
            fetchOrders();
        }
    }, [hasFetched, fetchOrders]);

    const formatTomanPrice = (price) => {
        const numeric = Number(price) || 0;
        return numeric <= 0 ? 'رایگان' : formatPriceWithCurrency(numeric);
    };

    const formatDate = (dateString) => {
        if (!dateString) return '—';
        return new Intl.DateTimeFormat('fa-IR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        }).format(new Date(dateString));
    };

    // ─── بج وضعیت سفارش (orderStatus) ────────────────────────────────────────
    const StatusBadge = ({ status }) => {
        const normalizedStatus = status?.trim()?.toLowerCase();
        const map = {
            paid: { label: 'پرداخت شده', cls: styles.orders__badgeSuccess },
            pending: { label: 'در انتظار پرداخت', cls: styles.orders__badgeWarning },
            shipped: { label: 'ارسال شده', cls: styles.orders__badgeDefault },
            delivered: { label: 'تحویل داده شد', cls: styles.orders__badgeSuccess },
            canceled: { label: 'لغو شده', cls: styles.orders__badgeDanger },
            cancelled: { label: 'لغو شده', cls: styles.orders__badgeDanger },
            failed: { label: 'ناموفق', cls: styles.orders__badgeDanger },
        };
        const { label, cls } = map[normalizedStatus] ?? { label: status || 'نامشخص', cls: styles.orders__badgeDefault };
        return <span className={`${styles.orders__badge} ${cls}`}>{label}</span>;
    };

    // ─── BUG FIX: بج وضعیت پرداخت (paymentStatus) ─────────────────────────
    // قبلاً فقط orderStatus نمایش داده می‌شد — برای کارت‌به‌کارت باید paymentStatus هم نشان داده شود.
    const PaymentStatusBadge = ({ status }) => {
        const map = {
            pending_payment: { label: 'منتظر فیش واریز', cls: styles.orders__badgeWarning },
            pending_verification: { label: 'در انتظار تأیید', cls: styles.orders__badgePending },
            paid: { label: 'پرداخت شده', cls: styles.orders__badgeSuccess },
            failed: { label: 'رد شد', cls: styles.orders__badgeDanger },
        };
        const { label, cls } = map[status] ?? { label: status || 'نامشخص', cls: styles.orders__badgeDefault };
        return <span className={`${styles.orders__badge} ${cls}`}>{label}</span>;
    };

    const ByeMoneyStatusBadges = ({ order }) => {
        const finStatus = order.financialStatus?.trim();
        const delStatus = order.deliveryStatus?.trim();

        const financialMap = {
            Paid: { label: 'پرداخت شده ✓', cls: styles.orders__badgeSuccess },
            AwaitingPayment: { label: 'در انتظار پرداخت', cls: styles.orders__badgeWarning },
            Processing: { label: 'در حال پردازش', cls: styles.orders__badgePending },
            Preparing: { label: 'در حال ثبت سفارش', cls: styles.orders__badgeDefault },
            Failed: { label: 'پرداخت ناموفق ⚠️', cls: styles.orders__badgeDanger },
            Expired: { label: 'منقضی شده', cls: styles.orders__badgeDanger },
            Cancelled: { label: 'لغو شده', cls: styles.orders__badgeDanger },
            RequiresReview: { label: 'نیازمند بررسی مالی', cls: styles.orders__badgePaymentFailed },
        };

        const deliveryMap = {
            Delivered: { label: 'تحویل داده شد ✓', cls: styles.orders__badgeSuccess },
            PartiallyDelivered: { label: 'تحویل بخشی از اقلام', cls: styles.orders__badgeWarning },
            Pending: { label: 'در انتظار تحویل', cls: styles.orders__badgeDefault },
            NotStarted: { label: 'تحویل آغاز نشده', cls: styles.orders__badgeDefault },
            Cancelled: { label: 'لغو شده', cls: styles.orders__badgeDanger },
        };

        if (finStatus === 'Paid' && delStatus === 'Cancelled') {
            const items = Array.isArray(order.items) ? order.items : [];
            const hasCourseItem = items.some(
                (i) => i?.type !== 'product' && String(i?.itemType || '').toLowerCase() !== 'product'
            );
            if (!hasCourseItem) {
                return (
                    <div className={styles.orders__badges}>
                        <span className={`${styles.orders__badge} ${styles.orders__badgeDanger}`}>سفارش لغو شد</span>
                    </div>
                );
            }
            return (
                <div className={styles.orders__badges}>
                    <span className={`${styles.orders__badge} ${styles.orders__badgeSuccess}`}>پرداخت شده ✓</span>
                    <span className={`${styles.orders__badge} ${styles.orders__badgeWarning}`}>کالای فیزیکی لغو شد</span>
                </div>
            );
        }

        const finEntry = financialMap[finStatus] ?? { label: finStatus || 'وضعیت مالی نامشخص', cls: styles.orders__badgeDefault };
        const showDeliveryBadge = finStatus === 'Paid' || (delStatus && delStatus !== 'NotStarted');
        const returnStatus = finStatus === 'Paid' ? order.carrierReturnStatus : null;
        const delEntry = returnStatus === 'PendingReview'
            ? { label: 'برگشت‌خورده', cls: styles.orders__badgeWarning }
            : returnStatus === 'ClosedWithoutSettlement'
                ? { label: 'تحویل ناموفق', cls: styles.orders__badgeDanger }
                : (deliveryMap[delStatus] ?? { label: delStatus || 'وضعیت تحویل نامشخص', cls: styles.orders__badgeDefault });

        return (
            <div className={styles.orders__badges}>
                <span className={`${styles.orders__badge} ${finEntry.cls}`}>{finEntry.label}</span>
                {showDeliveryBadge && (
                    <span className={`${styles.orders__badge} ${delEntry.cls}`}>{delEntry.label}</span>
                )}
            </div>
        );
    };

    const CombinedStatusBadge = ({ order }) => {
        if (order.source === 'byemoney') {
            return <ByeMoneyStatusBadges order={order} />;
        }

        const oStatus = order.orderStatus?.trim()?.toLowerCase();
        const pStatus = order.paymentStatus?.trim()?.toLowerCase();
        const isOnline = order.paymentMethod === 'online';
        const isCardToCard = order.paymentMethod === 'card_to_card';
        const isPaid = ['paid', 'shipped', 'delivered'].includes(oStatus) || pStatus === 'paid';
        const isFailedOrCanceled =
            oStatus === 'canceled' ||
            oStatus === 'cancelled' ||
            oStatus === 'rejected' ||
            pStatus === 'failed' ||
            pStatus === 'rejected';
        const hasDeliveryProgress = oStatus === 'shipped' || oStatus === 'delivered';

        // پرداخت آنلاین موفق (به همراه وضعیت ارسال/تحویل در صورت وجود)
        if (isOnline && isPaid) {
            if (hasDeliveryProgress) {
                return (
                    <div className={styles.orders__badges}>
                        <span className={`${styles.orders__badge} ${styles.orders__badgeSuccess}`}>پرداخت آنلاین موفق ✓</span>
                        <StatusBadge status={oStatus} />
                    </div>
                );
            }
            return <span className={`${styles.orders__badge} ${styles.orders__badgeSuccess}`}>پرداخت آنلاین موفق ✓</span>;
        }

        // پرداخت آنلاین ناموفق یا لغوشده — نه «رد شده» بلکه «ناموفق»
        if (isOnline && isFailedOrCanceled) {
            return <span className={`${styles.orders__badge} ${styles.orders__badgePaymentFailed}`}>پرداخت ناموفق ⚠️</span>;
        }

        // پرداخت آنلاین در انتظار
        if (isOnline) {
            return <span className={`${styles.orders__badge} ${styles.orders__badgeWarning}`}>در انتظار پرداخت</span>;
        }

        // کارت‌به‌کارت لغوشده / ردشده (پیش از بررسی pending_payment تا بج «منتظر فیش واریز» نگیرد)
        if (isCardToCard && isFailedOrCanceled) {
            return <StatusBadge status="canceled" />;
        }

        // کارت‌به‌کارت
        if (isCardToCard) {
            if (hasDeliveryProgress) {
                return (
                    <div className={styles.orders__badges}>
                        <PaymentStatusBadge status={pStatus || 'paid'} />
                        <StatusBadge status={oStatus} />
                    </div>
                );
            }
            return <PaymentStatusBadge status={pStatus} />;
        }

        // سایر حالات
        return <StatusBadge status={order.orderStatus} />;
    };

    if (isLoading) {
        return (
            <div className={styles.orders__loading}>
                <div className={styles.orders__spinner}></div>
                <p>در حال دریافت تاریخچه سفارشات...</p>
            </div>
        );
    }

    if (error) {
        return (
            <StatusMessage
                variant="error"
                icon="wifi-off"
                title="خطا در دریافت سفارشات"
                description={error}
                showRetry
                onRetry={() => fetchOrders(true)}
            />
        );
    }

    const groups = groupSharedCheckoutOrders(orders);
    const displayedOrders = limit ? groups.slice(0, limit) : groups;

    const HeadingTag = limit ? 'h2' : 'h1';
    const headingText = limit ? 'سفارش‌های اخیر' : 'تاریخچه سفارشات';

    if (!displayedOrders || displayedOrders.length === 0) {
        return (
            <div className={styles.orders}>
                {!limit && <HeadingTag className={styles.orders__title}>{headingText}</HeadingTag>}
                {byemoneyWarning && (
                    <div className={styles.orders__warning}>
                        <span>⚠️</span>
                        <span>امکان دریافت خریدهای جدید از سامانه مالی وجود ندارد؛ در حال حاضر فقط سفارش‌های استراپی نمایش داده می‌شوند.</span>
                    </div>
                )}
                <StatusMessage
                    variant="empty"
                    icon="orders"
                    headingAs="h2"
                    title="سفارشی ثبت نشده است"
                    description="شما تاکنون هیچ دوره‌ای ثبت نام نکرده‌اید یا سفارشی نداشته‌اید."
                    action={{
                        label: 'مشاهده دوره‌ها',
                        href: '/courses',
                        variant: 'primary',
                    }}
                />
            </div>
        );
    }

    return (
        <div className={styles.orders}>
            <HeadingTag className={styles.orders__title}>
                {headingText}
            </HeadingTag>

            {byemoneyWarning && (
                <div className={styles.orders__warning}>
                    <span>⚠️</span>
                    <span>امکان دریافت خریدهای جدید از سامانه مالی وجود ندارد؛ در حال حاضر فقط سفارش‌های استراپی نمایش داده می‌شوند.</span>
                </div>
            )}

            <div className={styles.orders__list}>
                {displayedOrders.map(({ key, batch, orders: groupOrders }) => {
                    const cards = groupOrders.map((orderData) => {
                        const order = orderData.attributes || orderData;
                        const isByeMoney = order.source === 'byemoney' || orderData.source === 'byemoney';
                        const isNoorOrder = isByeMoney || String(order.currency || '').trim().toLowerCase() === 'noor';
                        const legacyId = orderData.id != null
                            ? (/^\d+$/.test(String(orderData.id))
                                ? Number(orderData.id).toLocaleString('fa-IR', { useGrouping: false })
                                : String(orderData.id))
                            : '';
                        const id = isByeMoney
                            ? (order.orderNumber || (orderData.id ? String(orderData.id).slice(0, 8).toUpperCase() : ''))
                            : legacyId;
                        const items = Array.isArray(order.items) ? order.items : [];
                        const itemCount = order.itemCount ?? items.length;
                        const oStatus = order.orderStatus?.trim()?.toLowerCase();
                        const pStatus = order.paymentStatus?.trim()?.toLowerCase();
                        const isOrderFailedOrCanceled =
                            oStatus === 'canceled' ||
                            oStatus === 'cancelled' ||
                            oStatus === 'rejected' ||
                            pStatus === 'failed' ||
                            pStatus === 'rejected';
                        const canUploadReceipt =
                            order.paymentMethod === 'card_to_card' &&
                            pStatus === 'pending_payment' &&
                            !isOrderFailedOrCanceled;

                        return (
                            <article key={orderData.documentId || orderData.id} className={styles.orders__card}>
                                <div className={styles.orders__header}>
                                    <div className={styles.orders__headerInfo}>
                                        <span className={styles.orders__id}>سفارش #{id}</span>
                                        <span className={styles.orders__date}>{formatDate(order.createdAt)}</span>
                                        {batch && order.shippingOriginLabel && (
                                            <span className={styles.orders__origin}>مبدأ: {order.shippingOriginLabel}</span>
                                        )}
                                    </div>
                                    <div className={styles.orders__badges}>
                                        <CombinedStatusBadge order={order} />
                                    </div>
                                </div>

                                <div className={styles.orders__details}>
                                    <div className={styles.orders__detailItem}>
                                        <span className={styles.orders__label}>مبلغ کل:</span>
                                        <span className={styles.orders__value}>
                                            {order.totalPrice != null ? (
                                                isNoorOrder ? (
                                                    <PriceWithHint
                                                        price={order.totalPrice}
                                                        hideHint={true}
                                                        size="sm"
                                                    />
                                                ) : (
                                                    formatTomanPrice(order.totalPrice)
                                                )
                                            ) : (
                                                '—'
                                            )}
                                        </span>
                                    </div>
                                    <div className={styles.orders__detailItem}>
                                        <span className={styles.orders__label}>تعداد اقلام:</span>
                                      <span className={styles.orders__value}>{Number(itemCount || 0).toLocaleString('fa-IR')} قلم</span>
                                    </div>
                                    {(order.traceNo || order.trackingNumber || order.refNum) && (
                                        <div className={styles.orders__detailItem}>
                                            <span className={styles.orders__label}>کد پیگیری:</span>
                                            <span className={styles.orders__value} dir="ltr">
                                                {order.traceNo || order.trackingNumber || order.refNum}
                                            </span>
                                        </div>
                                    )}

                                    <Link
                                        href={`/profile/orders/${orderData.documentId || order.documentId || orderData.id}`}
                                        className={styles.orders__viewBtn}
                                        aria-label={`مشاهده جزئیات سفارش ${id}`}
                                    >
                                        {canUploadReceipt ? 'آپلود فیش پرداخت' : 'مشاهده جزئیات'}
                                    </Link>
                                </div>
                            </article>
                        );
                    });
                    if (!batch) return <Fragment key={key}>{cards}</Fragment>;
                    return (
                        <section key={key} className={styles.orders__batch} aria-label="خرید چندمبدأیی">
                            <div className={styles.orders__batchHeader}>
                                <div className={styles.orders__batchIdentity}>
                                    <span className={styles.orders__batchIcon}><Layers size={20} aria-hidden="true" /></span>
                                    <div className={styles.orders__batchText}>
                                        <strong>خرید چندمبدأیی</strong>
                                        <span>پرداخت مشترک · {batch.orderCount.toLocaleString('fa-IR')} سفارش</span>
                                    </div>
                                </div>
                                <div className={styles.orders__batchTotal} title="مبلغ کل خرید پیش از بازپرداخت‌های احتمالی">
                                    <span>مبلغ کل خرید</span>
                                    <PriceWithHint price={batch.totalInNoor} hideHint size="md" />
                                </div>
                            </div>
                            {cards}
                        </section>
                    );
                })}
            </div>
        </div>
    );
}
