'use client';

/**
 * @file src/components/admin/Orders/OrderTrackingControl.jsx
 * @description یک کد رهگیری برای کل سفارش، نه برای هر قلم.
 *
 * بای‌مانی کد را روی هر خرید فیزیکی نگه می‌دارد؛ این فرم همان کد را یک‌بار می‌گیرد
 * و برای همهٔ اقلام فیزیکیِ فعال و تحویل‌نشدهٔ همین سفارش ثبت می‌کند.
 */

import { useEffect, useMemo, useState } from 'react';
import { normalizeDigits } from '@/lib/phoneUtils';
import {
    getPhysicalDeliveryProvider,
    PHYSICAL_DELIVERY_PROVIDERS,
} from '@/lib/physicalDeliveryProviders';
import styles from './PhysicalDeliveryControl.module.scss';

const RIALS_PER_TOMAN = 10;
const costFormatter = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });

function isProductItem(item) {
    const type = String(item?.itemType || item?.type || '').toLowerCase();
    return type === 'product';
}

/** اقلام فیزیکی فعال که هنوز تحویل نشده‌اند و می‌توان کد رهگیری‌شان را ثبت کرد. */
export function trackablePurchases(detail, isPaid) {
    if (!isPaid || !Array.isArray(detail?.items)) return [];
    return detail.items.filter((item) => {
        if (!isProductItem(item) || !item.purchaseId) return false;
        const totalQty = Number(item.quantity) > 0 ? Number(item.quantity) : 1;
        const cancelledQty = Math.min(Number(item.cancelledQuantity) || 0, totalQty);
        if (cancelledQty >= totalQty) return false;
        return item.physicalDeliveryStatus !== 'Delivered';
    });
}

async function putDeliveryStatus(purchaseId, body) {
    const res = await fetch(
        `/api/admin/physical-purchases/${encodeURIComponent(purchaseId)}/delivery-status`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.data) {
        throw new Error(json?.error || 'ثبت کد رهگیری ناموفق بود.');
    }
    return json.data;
}

async function putManualCarrierCost(cartId, actualCarrierCostInToman) {
    const response = await fetch(
        `/api/admin/carts/${encodeURIComponent(cartId)}/manual-carrier-cost`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ actualCarrierCostInToman }),
        }
    );
    if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || 'ثبت هزینهٔ پست ناموفق بود.');
    }
}

export default function OrderTrackingControl({ detail, isPaid, onApplied = null }) {
    const targets = useMemo(() => trackablePurchases(detail, isPaid), [detail, isPaid]);
    const signature = targets
        .map((item) => [
            item.purchaseId,
            item.physicalDeliveryStatus || '',
            item.trackingCode || '',
            item.trackingProvider || '',
            item.providerParcelId || '',
        ].join(':'))
        .join('|');
    const loadedCode = targets.map((item) => item.trackingCode).find(Boolean) || '';
    const loadedProvider = targets.map((item) => item.trackingProvider).find(Boolean) || 'Manual';
    const loadedParcel = String(targets.map((item) => item.providerParcelId).find(Boolean) || '');

    const [trackingCode, setTrackingCode] = useState('');
    const [trackingProvider, setTrackingProvider] = useState('Manual');
    const [providerParcelId, setProviderParcelId] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);
    const savedCost = detail?.actualCarrierCostIrr == null
        ? null
        : detail.actualCarrierCostIrr / RIALS_PER_TOMAN;
    const [costInput, setCostInput] = useState(() => savedCost === null ? '' : costFormatter.format(savedCost));

    useEffect(() => {
        setCostInput(savedCost === null ? '' : costFormatter.format(savedCost));
    }, [detail?.cartId, savedCost]);

    useEffect(() => {
        setTrackingCode(loadedCode);
        setTrackingProvider(loadedProvider);
        setProviderParcelId(loadedParcel);
    }, [signature, detail, loadedCode, loadedProvider, loadedParcel]);

    const allPreparing = targets.every(
        (item) => !item.physicalDeliveryStatus || item.physicalDeliveryStatus === 'Preparing'
    );
    const requiresProviderReference =
        getPhysicalDeliveryProvider(trackingProvider)?.requiresProviderReference || false;
    const physicalItems = Array.isArray(detail?.items)
        ? detail.items.filter((item) => isProductItem(item) && item.purchaseId)
        : [];
    const hasProviderShipment = physicalItems.some((item) =>
        item.providerParcelId || (item.trackingProvider && item.trackingProvider !== 'Manual')
    );
    const hasManualShipment = !hasProviderShipment && physicalItems.some((item) =>
        item.trackingCode && ['Shipped', 'Delivered'].includes(item.physicalDeliveryStatus)
    );
    const showCostInput = Boolean(isPaid && detail?.cartId && !hasProviderShipment &&
        (targets.length > 0 || hasManualShipment) && trackingProvider === 'Manual');
    const costDigits = normalizeDigits(costInput).replace(/[٬,]/g, '');
    const enteredCost = /^[0-9]+$/.test(costDigits) ? Number(costDigits) : NaN;
    const costChanged = showCostInput && costDigits !== '' &&
        enteredCost !== savedCost && (savedCost === null || costInput !== costFormatter.format(savedCost));
    const validCost = Number.isSafeInteger(enteredCost * RIALS_PER_TOMAN);

    if (targets.length === 0 && !showCostInput && savedCost === null) return null;

    const save = async () => {
        const code = trackingCode.trim();
        const reference = providerParcelId.trim();
        const trackingChanged = code !== loadedCode || trackingProvider !== loadedProvider ||
            (requiresProviderReference && reference !== loadedParcel);
        const costOnly = targets.length === 0 || (
            costChanged && hasManualShipment && !trackingChanged &&
            targets.every((item) => item.physicalDeliveryStatus === 'Shipped')
        );
        if (busy || (costOnly && (!hasManualShipment || !costChanged))) return;
        if (costChanged && !validCost) {
            setMessage({ ok: false, text: 'هزینهٔ پست را به‌صورت مبلغ صحیح و غیرمنفی به تومان وارد کنید.' });
            return;
        }

        if (!costOnly && !code) {
            setMessage({ ok: false, text: 'کد رهگیری را وارد کنید.' });
            return;
        }

        setBusy(true);
        setMessage(null);
        let trackingSaved = false;
        try {
            if (!costOnly) {
                const body = { status: 'Shipped', trackingCode: code };
                if (allPreparing) {
                    body.trackingProvider = 'Manual';
                } else if (trackingProvider !== loadedProvider || (requiresProviderReference && reference)) {
                    body.trackingProvider = trackingProvider;
                    if (requiresProviderReference && reference) {
                        body.providerParcelId = reference;
                    }
                }
                for (const item of targets) {
                    await putDeliveryStatus(item.purchaseId, body);
                }
                trackingSaved = true;
            }
            if (costChanged) {
                await putManualCarrierCost(detail.cartId, enteredCost);
            }
            let text = 'کد رهگیری سفارش ثبت شد.';
            if (costChanged) {
                text = costOnly ? 'هزینهٔ پست ثبت شد.' : 'کد رهگیری و هزینهٔ پست ثبت شد.';
            }
            setMessage({ ok: true, text });
            if (typeof onApplied === 'function') onApplied();
        } catch (error) {
            const failure = error?.message || 'ذخیرهٔ اطلاعات ارسال ناموفق بود.';
            setMessage({ ok: false, text: trackingSaved ? `کد رهگیری ثبت شد. ${failure}` : failure });
            if (trackingSaved && typeof onApplied === 'function') onApplied();
        } finally {
            setBusy(false);
        }
    };

    const costField = showCostInput && (
        <>
            <label className={styles.trackingLabel} htmlFor="order-manual-carrier-cost">
                هزینهٔ واقعی پست (تومان، اختیاری)
            </label>
            <input
                id="order-manual-carrier-cost"
                className={styles.trackingInput}
                value={costInput}
                onChange={(event) => setCostInput(event.target.value)}
                onBlur={() => {
                    if (validCost) setCostInput(costFormatter.format(enteredCost));
                }}
                inputMode="numeric"
                dir="ltr"
                disabled={busy}
            />
        </>
    );

    return (
        <div data-testid="order-tracking" className={styles.container}>
            {targets.length > 0 && (allPreparing ? (
                <div className={styles.trackingBox} data-testid="manual-tracking-box">
                    <label className={styles.trackingLabel} htmlFor="order-tracking-code">
                        کد رهگیری سفارش
                    </label>
                    <input
                        id="order-tracking-code"
                        data-testid="tracking-code-input"
                        className={styles.trackingInput}
                        value={trackingCode}
                        onChange={(event) => setTrackingCode(event.target.value)}
                        placeholder="بارکد یا کد رهگیری پستی"
                        maxLength={50}
                        dir="ltr"
                        disabled={busy}
                    />
                    {costField}
                    <button
                        type="button"
                        data-testid="register-manual-tracking"
                        className={styles.saveCodeBtn}
                        onClick={save}
                        disabled={busy}
                    >
                        ثبت کد رهگیری دستی
                    </button>
                </div>
            ) : (
                <div className={styles.trackingBox}>
                    <label className={styles.trackingLabel} htmlFor="order-tracking-code">
                        کد رهگیری سفارش
                    </label>
                    <div className={styles.trackingRow}>
                        <input
                            id="order-tracking-code"
                            data-testid="tracking-code-input"
                            className={styles.trackingInput}
                            value={trackingCode}
                            onChange={(event) => setTrackingCode(event.target.value)}
                            placeholder="بارکد یا کد رهگیری پستی"
                            maxLength={50}
                            dir="ltr"
                            disabled={busy}
                        />
                        <select
                            data-testid="tracking-provider-select"
                            aria-label="منبع کد رهگیری"
                            className={styles.trackingProvider}
                            value={trackingProvider}
                            onChange={(event) => setTrackingProvider(event.target.value)}
                            disabled={busy || hasProviderShipment || Boolean(detail.cancelledPostexShipment)}
                        >
                            {PHYSICAL_DELIVERY_PROVIDERS.map((provider) => (
                                <option key={provider.value} value={provider.value}>
                                    {provider.label}
                                </option>
                            ))}
                        </select>
                    </div>
                    {requiresProviderReference && (
                        <>
                            <label className={styles.trackingLabel} htmlFor="provider-parcel-reference">
                                شناسهٔ ارجاع مرسوله نزد واسط پستی
                            </label>
                            <input
                                id="provider-parcel-reference"
                                data-testid="provider-parcel-reference-input"
                                className={styles.trackingInput}
                                value={providerParcelId}
                                onChange={(event) => setProviderParcelId(event.target.value)}
                                placeholder="شناسهٔ ارجاع مرسوله نزد واسط پستی"
                                maxLength={50}
                                dir="ltr"
                                disabled={busy}
                            />
                        </>
                    )}
                    {costField}
                    <button
                        type="button"
                        data-testid="save-tracking-code"
                        className={styles.saveCodeBtn}
                        onClick={save}
                        disabled={busy}
                    >
                        {showCostInput ? 'ذخیرهٔ اطلاعات ارسال' : 'ذخیرهٔ اطلاعات رهگیری'}
                    </button>
                </div>
            ))}
            {targets.length === 0 && showCostInput && (
                <div className={styles.trackingBox}>
                    {costField}
                    <button
                        type="button"
                        className={styles.saveCodeBtn}
                        onClick={save}
                        disabled={busy || !costChanged}
                    >
                        ذخیرهٔ هزینهٔ پست
                    </button>
                </div>
            )}
            {!showCostInput && savedCost !== null && (
                <p className={styles.trackingLabel}>هزینهٔ واقعی پست {costFormatter.format(savedCost)} تومان</p>
            )}
            {message && (
                <p
                    role={message.ok ? 'status' : 'alert'}
                    className={`${styles.message} ${message.ok ? styles['message--ok'] : styles['message--error']}`}
                    data-testid={message.ok ? 'delivery-message-ok' : 'delivery-message-alert'}
                >
                    {message.text}
                </p>
            )}
        </div>
    );
}
