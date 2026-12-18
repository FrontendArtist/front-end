'use client';

import { prepareCourseCart, purchaseCourseCart } from '@/lib/courseCartApi';
import { createCheckoutBatch, patchCheckoutBatch } from '@/lib/checkoutBatchApi';
import { ensurePaymentConnection } from '@/lib/client/paymentConnection';
import { invalidateProfileCache } from '@/lib/client/profileClientApi';
import { getCartItemExternalId } from '@/lib/cartItemIdentity';
import { useCartStore } from '@/store/useCartStore';
import { triggerLightUpdate } from '@/store/useLightStore';
import { useOrdersStore } from '@/store/useOrdersStore';
import { buyerFacingText } from '@/lib/buyerFacingText';

const inFlightBatches = new Map();

function submitGatewayPayment(payment) {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = payment.gatewayUrl || 'https://sep.shaparak.ir/OnlinePG/OnlinePG';
    form.style.display = 'none';
    for (const [name, value] of [['Token', payment.token], ['GetMethod', '']]) {
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = name;
        input.value = value;
        form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
}

function removeGroupItemsFromCart(group) {
    const committedIds = new Set(
        (group?.items || []).map((i) => String(i.externalId || i.externalCourseId || '')).filter(Boolean),
    );
    if (committedIds.size === 0) return;

    const currentItems = useCartStore.getState().items;
    for (const item of currentItems) {
        const extId = getCartItemExternalId(item);
        if (extId && committedIds.has(String(extId))) {
            useCartStore.getState().removeItem(item.id, item.type);
        }
    }
}

async function runFinalizeBatch({ batch, jwt, onlyGroupKeys = null, onProgress = null }) {
    const allGroups = Array.isArray(batch?.groups) ? batch.groups : [];
    const targetGroups = allGroups.filter(
        (g) => g.status === 'pending' && (!onlyGroupKeys || onlyGroupKeys.includes(g.groupKey)),
    );

    const paidGroups = allGroups.filter((g) => g.status === 'paid');
    if (targetGroups.length === 0) {
        return { status: 'completed', paidGroups };
    }

    for (let index = 0; index < targetGroups.length; index += 1) {
        const group = targetGroups[index];
        onProgress?.({
            index,
            total: targetGroups.length,
            group,
        });

        try {
            await prepareCourseCart(
                {
                    cartId: group.cartId,
                    items: group.items,
                    externalCourseIds: group.isDigital
                        ? group.items.map((i) => i.externalId)
                        : undefined,
                    couponCode: group.couponCodeForByeMoney || null,
                },
                jwt,
            );

            await purchaseCourseCart(group.cartId, jwt);

            removeGroupItemsFromCart(group);

            const paidGroup = { ...group, status: 'paid' };
            paidGroups.push(paidGroup);

            await patchCheckoutBatch(batch.batchId, {
                action: 'mark_group',
                groupKey: group.groupKey,
                groupStatus: 'paid',
            }).catch(() => null);
        } catch (error) {
            const errorMessage = buyerFacingText(error?.message, error?.reason) || 'ثبت این مرسوله با خطا مواجه شد.';
            const errorCode = error?.code || 'GROUP_PURCHASE_FAILED';

            await patchCheckoutBatch(batch.batchId, {
                action: 'mark_group',
                groupKey: group.groupKey,
                groupStatus: 'failed',
                errorCode,
                errorMessage,
            }).catch(() => null);

            const remainingGroups = targetGroups.slice(index + 1);
            triggerLightUpdate();
            invalidateProfileCache();
            useOrdersStore.getState().invalidateOrders();

            return {
                status: 'partial_failure',
                paidGroups,
                failedGroup: { ...group, status: 'failed', errorCode, errorMessage },
                remainingGroups,
            };
        }
    }

    useCartStore.getState().removeCoupon();
    triggerLightUpdate();
    invalidateProfileCache();
    useOrdersStore.getState().invalidateOrders();

    return {
        status: 'completed',
        paidGroups,
    };
}

/**
 * Sequentially registers N independent ByeMoney orders for a prepared checkout batch.
 * Protected by an in-flight lock per batchId against React StrictMode double-effects.
 */
export function finalizeCheckoutBatch({ batch, jwt, onlyGroupKeys = null, onProgress = null }) {
    if (!batch?.batchId || !jwt) {
        return Promise.reject(new Error('اطلاعات دسته تسویه یا نشست معتبر نیست.'));
    }
    const existing = inFlightBatches.get(batch.batchId);
    if (existing) {
        return existing;
    }
    const promise = runFinalizeBatch({ batch, jwt, onlyGroupKeys, onProgress }).finally(() => {
        if (inFlightBatches.get(batch.batchId) === promise) {
            inFlightBatches.delete(batch.batchId);
        }
    });
    inFlightBatches.set(batch.batchId, promise);
    return promise;
}

/**
 * Starts unified multi-origin checkout:
 * 1. Creates `checkout-batch` in Strapi (validating address, stock & global coupon).
 * 2. Calls `/api/payment/request` (`multi_origin_checkout`).
 * 3. If wallet covers total, routes to `/checkout/result?source=noor&batchId=...`.
 * 4. If shortfall > 0, redirects user once to SEP gateway.
 */
export async function startMultiOriginCheckout({
    items,
    couponCode = null,
    jwt,
    router = null,
    payOnline = false,
    onStageChange = null,
}) {
    if (!jwt) throw new Error('برای ثبت سفارش باید وارد حساب کاربری شوید.');
    if (!Array.isArray(items) || items.length === 0) {
        throw new Error('سبد خرید خالی است.');
    }

    onStageChange?.('preparing');
    await useCartStore.getState().cancelActiveCartBestEffort?.();
    const batch = await createCheckoutBatch({ items, couponCode });

    if (payOnline) {
        onStageChange?.('gateway');
        await ensurePaymentConnection();
    }

    const response = await fetch('/api/payment/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            paymentType: 'multi_origin_checkout',
            batchId: batch.batchId,
        }),
    });
    const payment = await response.json().catch(() => ({}));
    if (!response.ok || !payment.success) {
        const error = new Error(payment.message || payment.error || 'شروع پرداخت ممکن نیست.');
        if (payment.code) error.code = payment.code;
        if (payment.reason) error.reason = payment.reason;
        if (payment.unavailableItems) error.unavailableItems = payment.unavailableItems;
        throw error;
    }

    if (payment.paidWithWallet) {
        const target = `/checkout/result?source=noor&batchId=${encodeURIComponent(batch.batchId)}`;
        if (router?.push) router.push(target);
        else if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'test') {
            window.location.href = target;
        }
        return { success: true, paidWithWallet: true, batchId: batch.batchId };
    }

    if (!payment.token || !payment.topUpRequestId) {
        throw new Error('پاسخ درگاه پرداخت معتبر نیست.');
    }

    submitGatewayPayment(payment);
    return {
        success: true,
        awaitingPayment: true,
        batchId: batch.batchId,
        topUpRequestId: payment.topUpRequestId,
    };
}
