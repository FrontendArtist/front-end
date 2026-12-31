'use client';

import {
    clearStoredBatchId,
    createCheckoutBatch,
    getCheckoutBatch,
    getPendingBatchPayment,
    setPendingBatchPayment,
    getOrCreateBatchId,
    replaceStoredBatchId,
    sameBatchQuote,
    TERMINAL_BATCH_STATUSES,
} from '@/lib/checkoutBatchApi';
import { ensurePaymentConnection } from '@/lib/client/paymentConnection';
import { invalidateProfileCache } from '@/lib/client/profileClientApi';
import { triggerLightUpdate } from '@/store/useLightStore';
import { useOrdersStore } from '@/store/useOrdersStore';
import { buyerFacingText } from '@/lib/buyerFacingText';

function submitGatewayPayment(gateway) {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = gateway.gatewayUrl || 'https://sep.shaparak.ir/OnlinePG/OnlinePG';
    form.style.display = 'none';
    for (const [name, value] of [['Token', gateway.token], ['GetMethod', '']]) {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value;
        form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
}

function redirectToBatchResult(batchId, router) {
    const target = `/checkout/result?source=noor&batchId=${encodeURIComponent(batchId)}`;
    if (router?.push) {
        router.push(target);
    } else if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'test') {
        window.location.href = target;
    }
}

/**
 * Sends an explicit pay request for a reserved ByeMoney CheckoutBatch quoteVersion.
 * Never computes shortfall, never writes payment statuses, and never loops over orders.
 */
export async function payCheckoutBatch({
    batchId,
    quoteVersion,
    router = null,
    payOnline = false,
    onStageChange = null,
    onBeforeRequest = null,
    connectionChecked = false,
}) {
    if (!batchId || !quoteVersion) {
        throw new Error('اطلاعات پیشنهاد قیمت برای پرداخت معتبر نیست.');
    }

    if (payOnline) {
        if (!connectionChecked) await ensurePaymentConnection();
        onStageChange?.('gateway');
    }

    onBeforeRequest?.();
    const response = await fetch('/api/payment/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            paymentType: 'multi_origin_checkout',
            batchId,
            quoteVersion,
        }),
        cache: 'no-store',
    });
    const payment = await response.json().catch(() => ({}));
    if (!response.ok || !payment.success) {
        const error = new Error(buyerFacingText(payment.message || payment.error || 'شروع پرداخت ممکن نیست.', payment.code));
        error.status = response.status;
        if (payment.code) error.code = payment.code;
        if (payment.batchId) error.batchId = payment.batchId;
        if (Array.isArray(payment.lines)) error.lines = payment.lines;
        throw error;
    }

    const batch = payment.batch || null;
    const gateway = payment.gateway || null;

    if (gateway) {
        if (!gateway.token) {
            throw new Error('پاسخ درگاه پرداخت معتبر نیست.');
        }
        submitGatewayPayment(gateway);
        return {
            success: true,
            awaitingPayment: true,
            batch,
            gateway,
        };
    }

    if (batch?.status === 'Paid') {
        triggerLightUpdate();
        invalidateProfileCache();
        useOrdersStore.getState().invalidateOrders();
    }

    const resolvedBatchId = batch?.batchId || batchId;
    redirectToBatchResult(resolvedBatchId, router);

    return {
        success: true,
        paidWithWallet: batch?.status === 'Paid',
        pending: response.status === 202 || batch?.status === 'Finalizing' || batch?.status === 'AwaitingTopUp',
        batch,
        gateway: null,
    };
}

export function isAmbiguousBatchError(error) {
    if (!error) return false;
    if (['PAYMENT_CONNECTION_BLOCKED', 'PAYMENT_ATTEMPT_NOT_READY'].includes(error.code)) return false;
    const status = Number(error.status);
    if (status === 408 || status >= 500 || (status >= 200 && status < 300)) return true;
    if (error.code === 'BATCH_UNAVAILABLE') return true;
    if (!Number.isFinite(status) && !error.code) return true;
    if (error.name === 'AbortError' || error.name === 'TimeoutError') return true;
    return false;
}

export async function recoverPendingBatchPayment(userId, router, batchId = getPendingBatchPayment(userId)) {
    if (!batchId) return null;
    const batch = await getCheckoutBatch(batchId);
    if (batch?.batchId !== batchId || !batch.status) throw new Error('وضعیت پرداخت قبلی در دسترس نیست.');
    setPendingBatchPayment(userId, null);
    redirectToBatchResult(batchId, router);
    return { success: true, pending: true, batch };
}

/**
 * Starts or continues a multi-origin CheckoutBatch via ByeMoney API (I17).
 * 1. Reuses an already-Ready batch if provided by explicit user confirmation.
 * 2. Otherwise creates/reuses a stable `batchId` and calls `POST /api/checkout-batches/checkout`.
 * 3. If reservation quote differs from previewQuote, pauses without charging so user can accept the exact `quoteVersion`.
 * 4. Calls `/api/payment/request` with `{ paymentType: 'multi_origin_checkout', batchId, quoteVersion }`.
 */
export async function startMultiOriginCheckout({
    userId = null,
    items,
    couponCode = null,
    previewQuote = null,
    readyBatch = null,
    replaceTarget = null,
    batchIdOverride = null,
    forceFreshBatchId = false,
    router = null,
    payOnline = false,
    onStageChange = null,
}) {
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error('سبد خرید خالی است.');
    }

    const recoveredPayment = await recoverPendingBatchPayment(userId, router);
    if (recoveredPayment) return recoveredPayment;

    // قبل از ایجاد یا جایگزینی رزرو؛ منع اتصال نباید خرید قبلی را تغییر دهد.
    if (payOnline) await ensurePaymentConnection();

    let batch = readyBatch;
    let httpStatus = 200;

    if (!batch || batch.status !== 'Ready' || !batch.quoteVersion) {
        onStageChange?.('checking_cart');
        const batchId = batchIdOverride
            ? batchIdOverride
            : (replaceTarget || forceFreshBatchId)
                ? replaceStoredBatchId(userId, items, couponCode)
                : getOrCreateBatchId(userId, items, couponCode);
        try {
            const result = await createCheckoutBatch({
                batchId,
                items,
                couponCode,
                ...(replaceTarget ? { replaceTarget } : {}),
            });
            httpStatus = result.status;
            batch = result.batch;
        } catch (error) {
            if (error && typeof error === 'object') {
                if (!error.batchId) error.batchId = batchId;
            }
            if (isAmbiguousBatchError(error)) {
                try {
                    const recovered = typeof getCheckoutBatch === 'function'
                        ? await getCheckoutBatch(batchId)
                        : null;
                    if (recovered?.batchId) {
                        batch = recovered;
                        httpStatus = 200;
                    }
                } catch {
                    // اگر GET هم خطا داد (مثلاً 404 یا قطع شبکه)، همان batchId برای تکرار امن نگه داشته می‌شود.
                }
                if (!batch) {
                    if (error && typeof error === 'object') {
                        error.ambiguous = true;
                    }
                    throw error;
                }
            } else {
                if (error?.code && ['RESERVATION_EXPIRED', 'ITEM_UNAVAILABLE', 'STOCK_UNAVAILABLE', 'COUPON_INVALID', 'ORIGIN_INVALID', 'ADDRESS_CHANGED', 'ROUTE_CHANGED', 'BATCH_REPLACED'].includes(error.code)) {
                    clearStoredBatchId(userId, items, couponCode);
                }
                throw error;
            }
        }
    }

    if (!batch?.batchId) {
        throw new Error('پاسخ سامانه مالی برای ثبت رزرو معتبر نیست.');
    }

    if (TERMINAL_BATCH_STATUSES.has(batch.status)) {
        clearStoredBatchId(userId, items, couponCode);
        if (batch.status === 'Paid' || batch.status === 'Review') {
            redirectToBatchResult(batch.batchId, router);
        }
        return { success: false, terminal: true, batch };
    }

    if (httpStatus === 202 || batch.status === 'Preparing') {
        redirectToBatchResult(batch.batchId, router);
        return { success: true, pending: true, batch };
    }

    if (batch.status === 'AwaitingTopUp' || batch.status === 'Finalizing') {
        redirectToBatchResult(batch.batchId, router);
        return { success: true, pending: true, batch };
    }

    if (batch.status !== 'Ready' || !batch.quoteVersion) {
        throw new Error('دسته سفارش برای پرداخت آماده نیست. لطفاً وضعیت را دوباره بررسی کنید.');
    }

    if (!previewQuote || !sameBatchQuote(previewQuote, batch.quote)) {
        return {
            success: false,
            quoteChanged: true,
            batch,
        };
    }

    let outcome;
    try {
        outcome = await payCheckoutBatch({
            batchId: batch.batchId,
            quoteVersion: batch.quoteVersion,
            router,
            payOnline,
            onStageChange,
            onBeforeRequest: () => setPendingBatchPayment(userId, batch.batchId),
            connectionChecked: payOnline,
        });
        setPendingBatchPayment(userId, null);
    } catch (error) {
        if (!isAmbiguousBatchError(error)) {
            setPendingBatchPayment(userId, null);
            throw error;
        }
        try {
            return await recoverPendingBatchPayment(userId, router, batch.batchId);
        } catch {
            error.batchId = batch.batchId;
            error.ambiguous = true;
            throw error;
        }
    }

    if (outcome.batch && TERMINAL_BATCH_STATUSES.has(outcome.batch.status)) {
        clearStoredBatchId(userId, items, couponCode);
    }

    return outcome;
}
