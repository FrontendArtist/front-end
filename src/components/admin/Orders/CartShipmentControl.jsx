'use client';

/**
 * @file src/components/admin/Orders/CartShipmentControl.jsx
 * @description ساخت مرسوله نزد واسط پستی در سطح سبد خرید (PostEx)
 *
 * یک مرسوله برای تمام اقلام فیزیکی فعال سبد خرید ایجاد می‌کند.
 * مطابق D20 / BND-07 فراخوانی فقط از طریق route سروری Next.js انجام می‌شود.
 */

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getPhysicalDeliveryLabel } from '@/lib/physicalDelivery';
import AdminSelect from '../Shared/AdminSelect';
import { AdminField, AdminInput } from '../Shared/AdminField';
import AdminButton from '../Shared/AdminButton';
import AdminConfirmDialog from '../Shared/AdminConfirmDialog';
import styles from './PhysicalDeliveryControl.module.scss';
import { SHIPMENT_PARCEL_STATE } from './shipmentParcelState';

export const POSTEX_BOX_OPTIONS = Array.from({ length: 12 }, (_, i) => ({
    value: i + 1,
    label: `جعبه استاندارد ${i + 1}`,
}));

export function ShipmentFeedback({ message }) {
    if (!message) return null;
    return (
        <p
            role={message.ok ? 'status' : 'alert'}
            className={`${styles.message} ${message.ok ? styles['message--ok'] : styles['message--error']}`}
            data-testid={message.ok ? 'delivery-message-ok' : 'delivery-message-alert'}
        >
            {message.text}
        </p>
    );
}

export default function CartShipmentControl({
    cartId,
    shippingAddress = null,
    itemCount = null,
    recommendedBoxLabel = null,
    totalWeightGrams = null,
    suggestion,
    selection = null,
    onShipmentCreated = null,
    onShipmentMessage = null,
}) {
    const [busy, setBusy] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [message, setMessage] = useState(null);
    const [boxTypeId, setBoxTypeId] = useState('');
    const [weight, setWeight] = useState('');
    const reportMessage = onShipmentMessage || setMessage;
    const locked = selection?.state === SHIPMENT_PARCEL_STATE.PENDING;
    const boxFieldId = `box-type-select-${cartId}`;
    const weightFieldId = `parcel-weight-${cartId}`;
    const hasSuggestion = !!suggestion;
    const changedDuringPending = locked && suggestion?.itemsVersion !== selection.itemsVersion;
    const missing = (suggestion === null && !locked) || (!!selection && !locked) || changedDuringPending;
    const validWeight = /^\d+$/.test(weight) && Number(weight) > 0 && Number(weight) <= 2147483647;
    const reset = () => {
        setBoxTypeId(String(locked ? selection.boxTypeId : suggestion?.boxTypeId ?? ''));
        setWeight(String(locked ? selection.totalWeightGrams : suggestion?.totalWeightGrams ?? ''));
    };
    const open = () => {
        if (hasSuggestion || locked) reset();
        setConfirmOpen(true);
    };
    const normalizeWeight = (value) => value.replace(/[۰-۹٠-٩]/g, (digit) =>
        String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632)));


    const createShipment = async () => {
        if (!cartId || busy || missing || ((hasSuggestion || locked) && !validWeight)) return;
        setConfirmOpen(false);
        setBusy(true);
        reportMessage(null);

        const body = {
            provider: 'PostEx',
            ...(boxTypeId ? { boxTypeId: Number(boxTypeId) } : {}),
            ...((hasSuggestion || locked) ? { totalWeightGrams: Number(weight), itemsVersion: locked ? selection.itemsVersion : suggestion.itemsVersion } : {}),
        };

        try {
            const res = await fetch(`/api/admin/carts/${encodeURIComponent(cartId)}/shipments`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });

            const json = await res.json().catch(() => ({}));
            const payload = json?.data || json;

            if (res.ok) {
                const warning = typeof payload?.warning === 'string' ? payload.warning.trim() : '';
                const stillPreparing =
                    payload?.deliveryStatus === 'Preparing' ||
                    payload?.outcome === 'AwaitingTrackingCode';

                if (stillPreparing) {
                    reportMessage({
                        ok: false,
                        text: warning || 'کد پستی هنوز نیامده.',
                    });
                } else {
                    const statusText = getPhysicalDeliveryLabel(payload?.deliveryStatus) || 'ارسال‌شده';
                    reportMessage({
                        ok: true,
                        text: `مرسوله ثبت و وضعیت به «${statusText}» تغییر کرد.`,
                    });
                }

                if (typeof onShipmentCreated === 'function') {
                    onShipmentCreated(payload);
                }
            } else {
                reportMessage({
                    ok: false,
                    text: json?.error || json?.message || 'ساخت مرسوله نزد واسط پستی ناموفق بود.',
                });
                if ((hasSuggestion || locked) && typeof onShipmentCreated === "function") onShipmentCreated();
            }
        } catch {
            reportMessage({ ok: false, text: 'خطا در ارتباط با سرور.' });
            if ((hasSuggestion || locked) && typeof onShipmentCreated === "function") onShipmentCreated();
        } finally {
            setBusy(false);
        }
    };

    const selectedBoxLabel = boxTypeId
        ? `جعبه استاندارد ${boxTypeId}`
        : (recommendedBoxLabel || 'پیش‌فرض (محاسبهٔ خودکار)');
    const destination = [shippingAddress?.province, shippingAddress?.city].filter(Boolean).join('، ');
    const summaryRows = [
        shippingAddress?.recipientName && { label: 'گیرنده', value: shippingAddress.recipientName },
        destination && { label: 'مقصد ارسال', value: destination },
        itemCount > 0 && { label: 'تعداد اقلام', value: `${Number(itemCount).toLocaleString('fa-IR')} مورد` },
        !hasSuggestion && !locked && { label: 'سایز جعبه', value: selectedBoxLabel },
        !hasSuggestion && !locked && totalWeightGrams != null && Number(totalWeightGrams) > 0 && {
            label: 'وزن کل مرسوله',
            value: `${Number(totalWeightGrams).toLocaleString('fa-IR')} گرم`,
        },
    ].filter(Boolean);

    return (
        <div data-testid="cart-shipment-control" className={styles.dispatchBox}>
            <div className={styles.statusHeader}>
                <span className={styles.label}>ارسال با واسط پستی برای تمام اقلام این سفارش:</span>
            </div>

            {hasSuggestion || locked ? (
                <p className={styles.confirmValue}>
                    {locked ? "درخواست قبلی" : "پیشنهاد سیستم"}: سایز {locked ? selection.boxTypeId : suggestion.boxTypeId}، {Number(locked ? selection.totalWeightGrams : suggestion.totalWeightGrams).toLocaleString("fa-IR")} گرم
                </p>
            ) : missing ? <p role="status">اطلاعات وزن یا جعبه برای ثبت مرسوله کامل نیست.</p> : (
            <div className={styles.trackingBox}>
                <label className={styles.trackingLabel} htmlFor={boxFieldId}>
                    سایز جعبه (اختیاری — پیش‌فرض سیستم):
                </label>
                <AdminSelect
                    id={boxFieldId}
                    dataTestId="box-type-select"
                    value={boxTypeId}
                    onChange={(val) => setBoxTypeId(val)}
                    disabled={busy}
                    ariaLabel="سایز جعبه"
                    placeholder="پیش‌فرض (محاسبه خودکار بر اساس اقلام)"
                    options={[
                        { value: '', label: 'پیش‌فرض (محاسبه خودکار بر اساس اقلام)' },
                        ...POSTEX_BOX_OPTIONS.map((box) => ({
                            value: String(box.value),
                            label: box.label,
                        })),
                    ]}
                />
            </div>
            )}

            {changedDuringPending && <p role="alert" className={styles['message--error']}>اقلام پس از درخواست قبلی تغییر کرده‌اند. وضعیت مرسوله را در پستکس بررسی کنید.</p>}
            <button
                type="button"
                data-testid="create-provider-shipment"
                className={styles.createShipmentBtn}
                onClick={open}
                disabled={busy || missing}
            >
                {busy ? (
                    <span className={styles.spinner}>
                        <Loader2 size={14} className="spin" />
                        در حال ساخت مرسوله...
                    </span>
                ) : (
                    'ارسال با واسط پستی'
                )}
            </button>

            <AdminConfirmDialog
                isOpen={confirmOpen}
                onClose={() => setConfirmOpen(false)}
                onConfirm={createShipment}
                title="تأیید ثبت مرسوله در پستکس"
                confirmLabel="ثبت در پستکس"
                variant="primary"
                loading={busy}
                confirmDisabled={(hasSuggestion || locked) && !validWeight}
            >
                <div className={styles.confirmSummary} data-testid="postex-confirm-summary">
                    <div className={styles.confirmMeta}>
                        {summaryRows.map((row) => (
                            <div key={row.label} className={styles.confirmRow}>
                                <span className={styles.confirmKey}>{row.label}</span>
                                <span className={styles.confirmValue}>{row.value}</span>
                            </div>
                        ))}
                    </div>
                    {(hasSuggestion || locked) && (
                        <div className={styles.parcelFields}>
                            <AdminField label="سایز جعبه" htmlFor={boxFieldId} hint={!locked && suggestion && Number(boxTypeId) === suggestion.boxTypeId ? `ابعاد پیشنهادی: ${[suggestion.lengthCm, suggestion.widthCm, suggestion.heightCm].map(value => Number(value).toLocaleString("fa-IR")).join(" × ")} سانتی‌متر` : undefined}>
                                <AdminSelect id={boxFieldId} ariaLabel="سایز جعبه" value={boxTypeId} onChange={setBoxTypeId}
                                    disabled={locked} options={POSTEX_BOX_OPTIONS.map(box => ({...box, value: String(box.value)}))} />
                            </AdminField>
                            <AdminField label="وزن کل با بسته‌بندی (گرم)" htmlFor={weightFieldId}
                                hint={locked ? 'تا تعیین تکلیف درخواست قبلی قابل تغییر نیست.' : 'وزن پیشنهادی فقط جمع وزن کالاهاست؛ وزن بسته را وارد کنید.'}
                                error={validWeight ? null : 'وزن صحیح و مثبت وارد کنید.'}>
                                <AdminInput id={weightFieldId} inputMode="numeric" value={weight}
                                    onChange={e => setWeight(normalizeWeight(e.target.value))} disabled={locked} />
                            </AdminField>
                            {!locked && <AdminButton variant="ghost" size="sm" onClick={reset}>بازگردانی پیشنهاد سیستم</AdminButton>}
                        </div>
                    )}
                </div>
            </AdminConfirmDialog>
            {!onShipmentMessage && <ShipmentFeedback message={message} />}
        </div>
    );
}
