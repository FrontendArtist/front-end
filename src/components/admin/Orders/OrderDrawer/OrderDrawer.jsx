'use client';

/**
 * @file src/components/admin/Orders/OrderDrawer/OrderDrawer.jsx
 * @description کشوی جزئیات سفارش بای‌مانی با سه تب: خلاصه / اقلام و ارسال / خط زمانی (ADMIN-ORDERS-REDESIGN)
 *
 * این کشو جزئیات سفارش‌های بای‌مانی در `/admin/orders` است، نه سفارش‌های قدیمی `/admin/orders/legacy`.
 * داده و کنترل‌های عملیاتی از پنل قبلی می‌آیند (useOrderTracking، OrderItemsList با کنترل ارسال و لغو کالا،
 * PendingRestockNotice و Timeline). ارسال به پستکس، کد رهگیری و وضعیت مرسوله هر کدام یک‌بار برای کل سفارش‌اند.
 * شناسهٔ کامل فقط با دکمهٔ کپی، و نشان ارسال در سرصفحه از روی همان اقلام ساخته می‌شود.
 * فقط‌مشاهده است جز وضعیت ارسال و لغو کالا (TASK-ADMIN-ORDER-OPS-REVIEW).
 */

import { useEffect, useState } from 'react';
import {
    Copy, Link2, User, Phone, Receipt, Package, History, MapPin, AlertTriangle, ChevronLeft,
} from 'lucide-react';
import AdminDrawer, {
    AdminDrawerActionButton,
    AdminDrawerCard,
    AdminDrawerField,
    AdminDrawerFields,
    AdminDrawerIconButton,
    AdminDrawerProfile,
} from '@/components/admin/Shared/AdminDrawer';
import drawerStyles from '@/components/admin/Shared/AdminDrawer.module.scss';
import {
    useOrderTracking, OrderItemsList, OrderWarnings, Timeline, formatTime,
} from '../ByeMoneyOrderPanel';
import { shippingOriginText } from '@/lib/shippingOrigin';
import PendingRestockNotice from '../PendingRestockNotice';
import { canShowReceipt, getFinancialStatusConfig } from '@/lib/admin/orderTracking';
import { shortOrderNumber, getItemsShippingState, getCarrierReturnBadge, getCarrierAlertBadge, getCancelledPostexRefundBadge, isPostexCancellationPending, carrierAlertStatusOf, CARRIER_ALERT_STATUS_LABELS, RESTOCK_BADGE_TOOLTIP } from '@/lib/admin/orderDisplay';
import styles from './OrderDrawer.module.scss';
import PaymentReference from '@/components/ui/PaymentReference/PaymentReference';

const fa = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('fa-IR'));

const SOURCE_LABELS = {
    Cart: 'سبد خرید',
    TopUpCheckout: 'شارژ و خرید',
    DirectPurchase: 'خرید مستقیم',
    Purchase: 'خرید مستقیم',
};

const TABS = [
    { key: 'summary', label: 'خلاصه', icon: Receipt },
    { key: 'items', label: 'اقلام و ارسال', icon: Package },
    { key: 'timeline', label: 'خط زمانی', icon: History },
];

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(String(text));
        return true;
    } catch {
        return false;
    }
}

function AmountRow({ label, value, tone }) {
    return (
        <div className={`${styles.amounts__row} ${tone ? styles[`amounts__row--${tone}`] : ''}`}>
            <span>{label}</span>
            <span className={styles.amounts__value}>{value}</span>
        </div>
    );
}

function PaymentBreakdownSection({ isPaid, paidAmount, breakdown }) {
    if (!isPaid || !(Number(paidAmount) > 0)) return null;

    if (!breakdown) {
        return (
            <p className={styles.breakdown__empty} data-testid="payment-breakdown-missing">
                تفکیک ثبت نشده
            </p>
        );
    }

    const gift = Number(breakdown.giftAmountInNoor) || 0;
    const regular = Number(breakdown.regularAmountInNoor) || 0;

    if (breakdown.isSharedGatewayTopUp) {
        const batchTotal = breakdown.batchTotalInNoor;
        const batchGateway = breakdown.batchGatewayTopUpTotalInNoor ?? breakdown.batchGatewayTopUpAppliedInNoor;
        const batchRial = breakdown.batchGatewayTopUpAmountRial;
        const batchPrevious = Number(breakdown.batchPreviousWalletRegularInNoor) || 0;

        return (
            <div className={styles.breakdown} data-testid="payment-breakdown">
                <div className={styles.breakdown__title}>منابع پرداخت</div>
                {gift > 0 && (
                    <div className={styles.breakdown__row}>
                        <span>نور هدیه</span>
                        <span className={styles.breakdown__value}>{fa(gift)} نور</span>
                    </div>
                )}
                {regular > 0 && (
                    <div className={styles.breakdown__row}>
                        <span>نور عادی</span>
                        <span className={styles.breakdown__value}>{fa(regular)} نور</span>
                    </div>
                )}
                <div className={styles.breakdown__batch} data-testid="payment-breakdown-shared-note">
                    <div className={styles.breakdown__batchTitle}>
                        پرداخت هم‌زمان با شارژ درگاه مشترک
                    </div>
                    {batchTotal != null && (
                        <div className={styles.breakdown__row}>
                            <span>جمع کل خرید هم‌زمان</span>
                            <span className={styles.breakdown__value}>{fa(batchTotal)} نور</span>
                        </div>
                    )}
                    {batchGateway != null && (
                        <div className={styles.breakdown__row}>
                            <span>شارژ درگاه مشترک</span>
                            <span className={styles.breakdown__value}>
                                {fa(batchGateway)} نور
                                {batchRial != null && batchRial > 0 && (
                                    <span className={styles.breakdown__sub}> (معادل {fa(batchRial)} ریال)</span>
                                )}
                            </span>
                        </div>
                    )}
                    {batchPrevious > 0 && (
                        <div className={styles.breakdown__row}>
                            <span>موجودی قبلی کیف پول</span>
                            <span className={styles.breakdown__value}>{fa(batchPrevious)} نور</span>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    const previousWallet = Number(breakdown.previousWalletRegularInNoor) || 0;
    const gatewayApplied = Number(breakdown.gatewayTopUpAppliedInNoor) || 0;
    const gatewayTotal = breakdown.gatewayTopUpTotalInNoor;
    const gatewayRial = breakdown.gatewayTopUpAmountRial;
    const hasSurplus = gatewayTotal != null && gatewayTotal > gatewayApplied;
    const gatewayValue = hasSurplus
        ? `${fa(gatewayApplied)} نور از شارژ ${fa(gatewayTotal)} نوری درگاه`
        : `${fa(gatewayApplied)} نور`;
    const gatewayRialText = gatewayRial != null && gatewayRial > 0 ? ` (معادل ${fa(gatewayRial)} ریال)` : '';

    return (
        <div className={styles.breakdown} data-testid="payment-breakdown">
            <div className={styles.breakdown__title}>منابع پرداخت</div>
            {gift > 0 && (
                <div className={styles.breakdown__row}>
                    <span>نور هدیه</span>
                    <span className={styles.breakdown__value}>{fa(gift)} نور</span>
                </div>
            )}
            {previousWallet > 0 && (
                <div className={styles.breakdown__row}>
                    <span>موجودی قبلی کیف پول (عادی)</span>
                    <span className={styles.breakdown__value}>{fa(previousWallet)} نور</span>
                </div>
            )}
            {gatewayApplied > 0 && (
                <div className={styles.breakdown__row}>
                    <span>پرداخت آنلاین از درگاه</span>
                    <span className={styles.breakdown__value}>
                        {gatewayValue}
                        {gatewayRialText && (
                            <span className={styles.breakdown__sub}>{gatewayRialText}</span>
                        )}
                    </span>
                </div>
            )}
        </div>
    );
}

function SummaryTab({ order, data, isPaid, restockPending, onGoItems }) {
    const { order: detail, receipt, buyer, adminOrigin } = data;
    const summary = receipt?.cartSummary;
    const discount = (summary?.itemDiscountInNoor || 0) + (summary?.couponDiscountInNoor || 0);
    const itemRefunded = (detail.items || []).reduce(
        (s, i) => s + (Number(i.refundedRegularInNoor) || 0) + (Number(i.refundedGiftInNoor) || 0),
        0
    );
    const shippingRefunded = (Number(detail.shippingRegularRefundInNoor) || 0)
        + (Number(detail.shippingGiftRefundInNoor) || 0);
    const refunded = itemRefunded + shippingRefunded;
    const paid = isPaid && receipt ? receipt.finalAmountInNoor : detail.finalAmountInNoor;
    const buyerName = order.buyerName || buyer?.displayName || 'نام ثبت نشده';
    const alertStatus = carrierAlertStatusOf(detail.items);

    return (
        <div className={drawerStyles.stack}>
            {restockPending && (
                <button type="button" className={styles.inlineAlert} onClick={onGoItems}>
                    <AlertTriangle size={16} aria-hidden="true" />
                    <span>موجودی لغو این سفارش برنگشته و نیاز به اصلاح دستی دارد.</span>
                    <span className={styles.inlineAlert__cta}>
                        مشاهده <ChevronLeft size={14} aria-hidden="true" />
                    </span>
                </button>
            )}

            <AdminDrawerProfile
                icon={User}
                name={buyerName}
                ariaLabel="خریدار"
                subtitle={order.buyerPhone ? (
                    <>
                        <Phone size={12} aria-hidden="true" /> {order.buyerPhone}
                    </>
                ) : null}
            />

            <AdminDrawerCard ariaLabel="مشخصات سفارش">
                <AdminDrawerFields>
                    <AdminDrawerField label="تاریخ ثبت">{formatTime(detail.createdAtUtc)}</AdminDrawerField>
                    {isPaid && receipt?.purchasedAtUtc && (
                        <AdminDrawerField label="زمان پرداخت">{formatTime(receipt.purchasedAtUtc)}</AdminDrawerField>
                    )}
                    {data.paymentReference?.clientReferenceCode && (
                        <AdminDrawerField label={data.paymentReference.isShared ? 'کد پرداخت مشترک' : 'کد پیگیری پرداخت'}>
                            <PaymentReference value={data.paymentReference.clientReferenceCode} />
                        </AdminDrawerField>
                    )}
                    <AdminDrawerField label="نوع">{SOURCE_LABELS[detail.sourceType] || detail.sourceType || '—'}</AdminDrawerField>
                    <AdminDrawerField label="تعداد اقلام">{fa(detail.items?.length ?? detail.itemCount)}</AdminDrawerField>
                    {adminOrigin && (
                        <AdminDrawerField label="ثبت دستی توسط">{adminOrigin.adminName || adminOrigin.adminExternalUserId}</AdminDrawerField>
                    )}
                    {adminOrigin?.freeReason && <AdminDrawerField label="علت رایگان">{adminOrigin.freeReason}</AdminDrawerField>}
                    {alertStatus !== 'None' && (
                        <AdminDrawerField label="هشدار مرسوله">{CARRIER_ALERT_STATUS_LABELS[alertStatus] || alertStatus}</AdminDrawerField>
                    )}
                    {detail.cancelledPostexShipment && (
                        <>
                            <AdminDrawerField label="لغو مرسولهٔ قبلی پستکس">
                                {isPostexCancellationPending(detail.cancelledPostexShipment) ? 'در انتظار تأیید' : 'لغو قطعی'}
                            </AdminDrawerField>
                            <AdminDrawerField label="استرداد کرایهٔ قبلی پستکس">
                                {detail.cancelledPostexShipment.refundConfirmedAtUtc ? 'استرداد تأیید شده' : 'در انتظار استرداد'}
                            </AdminDrawerField>
                        </>
                    )}
                    {receipt?.couponCode && <AdminDrawerField label="کد تخفیف" ltr>{receipt.couponCode}</AdminDrawerField>}
                </AdminDrawerFields>
            </AdminDrawerCard>

            <AdminDrawerCard title="مبلغ" ariaLabel="مبلغ">
                <div className={styles.amounts} data-testid="order-receipt">
                    {summary && <AmountRow label="جمع قیمت اقلام" value={`${fa(summary.originalTotalInNoor)} نور`} />}
                    {discount > 0 && <AmountRow label="تخفیف" value={`− ${fa(discount)} نور`} tone="muted" />}
                    {summary && (
                        <AmountRow
                            label="هزینهٔ ارسال و بسته‌بندی"
                            value={summary.shippingAmountInNoor > 0 ? `${fa(summary.shippingAmountInNoor)} نور` : 'رایگان'}
                        />
                    )}
                    <AmountRow label={isPaid ? 'مبلغ پرداختی' : 'مبلغ نهایی'} value={`${fa(paid)} نور`} tone="strong" />
                    <PaymentBreakdownSection isPaid={isPaid} paidAmount={paid} breakdown={data.paymentBreakdown} />
                    {refunded > 0 && (
                        <>
                            {itemRefunded > 0 && (
                                <AmountRow label="برگشتی به نور (لغو کالا)" value={`− ${fa(itemRefunded)} نور`} tone="refund" />
                            )}
                            {shippingRefunded > 0 && (
                                <AmountRow label="برگشتی هزینهٔ ارسال" value={`− ${fa(shippingRefunded)} نور`} tone="refund" />
                            )}
                            <AmountRow label="مبلغ نهایی پس از برگشت" value={`${fa(Math.max(0, Number(paid || 0) - refunded))} نور`} tone="net" />
                        </>
                    )}
                </div>
            </AdminDrawerCard>

            <AdminDrawerCard title="آخرین ویرایش" ariaLabel="آخرین ویرایش">
                <AdminDrawerFields>
                    <AdminDrawerField label="آخرین ویرایش توسط" fullWidth>
                        {data.lastEditedBy?.adminName || data.lastEditedBy?.adminExternalUserId || 'ثبت نشده'}
                    </AdminDrawerField>
                </AdminDrawerFields>
            </AdminDrawerCard>
        </div>
    );
}

function ItemsTab({ data, isPaid, onReload, onShippingChanged, onItemStatus, onRestockCleared, onCarrierResolved, onCarrierAlertResolved, onRefundReload, onRefundRecorded, onPostexChanged }) {
    const { order: detail, shippingAddress, shippingOrigin } = data;
    const originName = shippingOriginText(shippingOrigin);
    return (
        <div className={drawerStyles.stack}>
            {detail.cartId && (
                <PendingRestockNotice cartId={detail.cartId} items={detail.items} onCleared={onRestockCleared} />
            )}
            <OrderItemsList
                detail={detail}
                isPaid={isPaid}
                shippingAddress={shippingAddress}
                onReload={onReload}
                onShippingChanged={onShippingChanged}
                onItemStatus={onItemStatus}
                onCarrierResolved={onCarrierResolved}
                onCarrierAlertResolved={onCarrierAlertResolved}
                onRefundReload={onRefundReload}
                onRefundRecorded={onRefundRecorded}
                onPostexChanged={onPostexChanged}
            />
            {shippingAddress && (
                <AdminDrawerCard title="آدرس تحویل" icon={MapPin} data-testid="shipping-address">
                    <div className={styles.address__who}>
                        <span className={styles.address__name}>{shippingAddress.recipientName}</span>
                        {shippingAddress.recipientPhone && (
                            <span className={styles.address__phone} dir="ltr">
                                <Phone size={12} aria-hidden="true" /> {shippingAddress.recipientPhone}
                            </span>
                        )}
                    </div>
                    <p className={styles.address__line}>
                        {[shippingAddress.province, shippingAddress.city, shippingAddress.fullAddress].filter(Boolean).join('، ')}
                    </p>
                    {shippingAddress.postalCode && (
                        <p className={styles.address__postal}>کد پستی: <span dir="ltr">{shippingAddress.postalCode}</span></p>
                    )}
                    {originName && <p className={styles.address__line} data-testid="shipping-origin">مبدأ ارسال: {originName}</p>}
                </AdminDrawerCard>
            )}
            {!shippingAddress && originName && (
                <AdminDrawerCard title="مبدأ ارسال" data-testid="shipping-origin">
                    <p className={styles.address__line}>{originName}</p>
                </AdminDrawerCard>
            )}
        </div>
    );
}

/**
 * @param {{ order: { orderId: string, buyerName?: string, buyerPhone?: string, financialStatus?: string },
 *   restockPending?: boolean, onClose: () => void, onToast?: (msg: string, tone?: string) => void,
 *   onChanged?: () => void, onRestockCleared?: () => void, shareUrl?: string }} props
 */
export default function OrderDrawer({ order, restockPending = false, onClose, onToast, onChanged, onRestockCleared, onCarrierResolved, onCarrierAlertResolved, onRefundRecorded, shareUrl }) {
    const [tab, setTab] = useState('summary');
    const { state, reload, setItemDeliveryStatus } = useOrderTracking(order);
    const notify = (msg, tone) => onToast && onToast(msg, tone);

    // سفارش دیگری باز شد: از تب خلاصه شروع شود
    useEffect(() => setTab('summary'), [order.orderId]);

    const data = state.data;
    const detail = data?.order;
    const isPaid = canShowReceipt(detail);
    const fin = getFinancialStatusConfig(detail?.financialStatus || order.financialStatus);
    const shipping = detail ? getItemsShippingState(detail.items) : null;

    const handleItemStatus = (purchaseId, status) => {
        setItemDeliveryStatus(purchaseId, status);
        onChanged && onChanged();
    };
    const handleCarrierResolved = (status) => {
        reload();
        if (onCarrierResolved) onCarrierResolved(status);
    };
    const handleReload = () => {
        reload();
        onChanged && onChanged();
    };
    const handleShippingChanged = () => {
        reload({ keepVisible: true });
        onChanged && onChanged();
    };
    const handleCarrierAlertResolved = (status) => {
        handleReload();
        notify('تعیین تکلیف هشدار ثبت شد.');
        if (onCarrierAlertResolved) onCarrierAlertResolved(status);
    };
    const handlePostexChanged = (action) => {
        handleReload();
        if (action === 'refund-confirmed') {
            notify('تأیید استرداد کامل کرایهٔ پستکس ثبت شد.', 'success');
        } else if (action === 'cancellation-confirmed') {
            notify('تأیید نهایی لغو پستکس ثبت شد.', 'success');
        } else {
            notify('مرسولهٔ قبلی پستکس بازنشانی شد و سفارش به «آماده‌سازی» برگشت.', 'success');
        }
    };
    const carrierBadge = getCarrierReturnBadge(order.carrierReturnStatus);
    const carrierAlertStatus = order.carrierAlertStatus && order.carrierAlertStatus !== 'None'
        ? order.carrierAlertStatus
        : carrierAlertStatusOf(detail?.items);
    const carrierAlertBadge = getCarrierAlertBadge(carrierAlertStatus);
    const postexRefundBadge = getCancelledPostexRefundBadge(detail?.cancelledPostexShipment);

    const badges = [
        { key: 'fin', label: fin.label, variant: fin.variant, tooltip: fin.tooltip },
        shipping && { key: 'shipping', ...shipping },
        postexRefundBadge && { key: 'postexRefund', ...postexRefundBadge },
        carrierBadge && { key: 'carrier', ...carrierBadge },
        carrierAlertBadge && { key: 'carrierAlert', ...carrierAlertBadge },
        restockPending && { key: 'restock', label: 'موجودی برنگشته', variant: 'warning', tooltip: RESTOCK_BADGE_TOOLTIP },
    ].filter(Boolean);

    const tabs = TABS.map(({ key, label, icon }) => ({
        key,
        label,
        icon,
        count: key === 'items' ? detail?.items?.length : key === 'timeline' ? data?.timeline?.length : null,
    }));

    return (
        <AdminDrawer
            isOpen
            onClose={onClose}
            eyebrow="جزئیات سفارش"
            titleDir="ltr"
            titleClassName={styles.monoTitle}
            title={(
                <button
                    type="button"
                    className={styles.shortCodeBtn}
                    title="کپی کد کوتاه سفارش"
                    aria-label="کپی کد کوتاه سفارش"
                    onClick={async () => notify((await copyText(`#${shortOrderNumber(order.orderId)}`)) ? 'کد کوتاه سفارش کپی شد.' : 'کپی ناموفق بود.', 'success')}
                >
                    <span>#{shortOrderNumber(order.orderId)}</span>
                    <Copy size={13} aria-hidden="true" />
                </button>
            )}
            actions={(
                <>
                    <AdminDrawerActionButton
                        icon={Copy}
                        label="کپی شناسه کامل"
                        onClick={async () => notify((await copyText(order.orderId)) ? 'شناسه کامل سفارش کپی شد.' : 'کپی ناموفق بود.', 'success')}
                    />
                    {shareUrl && (
                        <AdminDrawerIconButton
                            icon={Link2}
                            label="کپی لینک این سفارش"
                            onClick={async () => notify((await copyText(shareUrl)) ? 'لینک سفارش کپی شد.' : 'کپی ناموفق بود.', 'success')}
                        />
                    )}
                </>
            )}
            onRefresh={reload}
            refreshing={state.loading}
            badges={badges}
            tabs={tabs}
            activeTab={tab}
            onTabChange={setTab}
            tabsAriaLabel="بخش‌های جزئیات سفارش"
            loading={state.loading}
            loadingLabel="در حال دریافت جزئیات سفارش"
            error={!state.loading && (state.error || !data) ? (state.error || 'جزئیات سفارش در دسترس نیست.') : null}
            onRetry={reload}
        >
            {data && (
                <>
                    <OrderWarnings warnings={data.warnings} />
                    {tab === 'summary' && (
                        <SummaryTab
                            order={order}
                            data={data}
                            isPaid={isPaid}
                            restockPending={restockPending}
                            onGoItems={() => setTab('items')}
                        />
                    )}
                    {tab === 'items' && (
                        <ItemsTab
                            data={data}
                            isPaid={isPaid}
                            onReload={() => { handleReload(); notify('لغو کالا ثبت شد.'); }}
                            onShippingChanged={handleShippingChanged}
                            onItemStatus={handleItemStatus}
                            onCarrierResolved={handleCarrierResolved}
                            onCarrierAlertResolved={handleCarrierAlertResolved}
                            onRefundReload={() => reload({ keepVisible: true })}
                            onRefundRecorded={onRefundRecorded}
                            onPostexChanged={handlePostexChanged}
                            onRestockCleared={() => { onRestockCleared && onRestockCleared(); notify('برگشت موجودی ثبت شد.'); }}
                        />
                    )}
                    {tab === 'timeline' && (
                        <AdminDrawerCard>
                            <Timeline events={data.timeline || []} visibleCount={Infinity} />
                        </AdminDrawerCard>
                    )}
                </>
            )}
        </AdminDrawer>
    );
}
