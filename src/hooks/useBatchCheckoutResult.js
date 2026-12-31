'use client';
import { SERVER_CART_EVENT_KEY } from '@/lib/cartSyncMerge';

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as NextAuthReact from 'next-auth/react';
import {
    cancelCheckoutBatch,
    clearStoredBatchReferences,
    extractPurchasedLines,
    getBatchReasonMessage,
    getCheckoutBatch,
    getCheckoutBatchByTopUp,
    isBatchPollingNeeded,
    TERMINAL_BATCH_STATUSES,
} from '@/lib/checkoutBatchApi';
import { buyerFacingText } from '@/lib/buyerFacingText';
import { fetchProfileCartData, invalidateProfileCache } from '@/lib/client/profileClientApi';
import { useCartStore } from '@/store/useCartStore';
import { triggerLightUpdate } from '@/store/useLightStore';
import { useOrdersStore } from '@/store/useOrdersStore';

const POLL_DELAY_MS = 2000;
const MAX_POLLS = 20;

function useContextSession() {
    return useContext(NextAuthReact.SessionContext) || { data: null, status: 'unauthenticated' };
}

const useSafeSession = (NextAuthReact.SessionContext && !NextAuthReact.useSession?._isMockFunction)
    ? useContextSession
    : NextAuthReact.useSession;

function mapBatchToPhase(batch) {
    if (!batch || typeof batch !== 'object') return 'unknown';
    switch (batch.status) {
        case 'Preparing':
            return 'preparing';
        case 'Ready':
            return 'ready';
        case 'AwaitingTopUp':
            if (['Rejected', 'ManuallyRefunded'].includes(batch.topUpStatus)) return 'failed';
            if (['UnderReview', 'Unresolved'].includes(batch.topUpStatus)) return 'review';
            if (batch.topUpStatus === 'Confirmed') return 'finalizing';
            return 'awaiting_topup';
        case 'Finalizing':
            return 'finalizing';
        case 'Paid':
            if (batch.syncStatus === 'CommitPending') return 'paid_syncing';
            if (batch.syncStatus === 'ManualReview') return 'paid_manual_review';
            return 'completed';
        case 'Cancelled':
            return 'cancelled';
        case 'Expired':
            return 'expired';
        case 'Review':
            return 'review';
        case 'Failed':
            return 'failed';
        default:
            return 'unknown';
    }
}

function buildOrderViews(batch) {
    if (!batch || batch.status !== 'Paid' || !Array.isArray(batch.orders)) return [];
    const groups = Array.isArray(batch.quote?.groups) ? batch.quote.groups : [];
    const groupMap = new Map(groups.map((g) => [g.groupKey, g]));

    return batch.orders.map((order) => {
        const group = groupMap.get(order.groupKey) || null;
        const isDigital = order.groupKey === 'digital' || !group?.shippingOriginId;
        return {
            groupKey: order.groupKey,
            cartId: order.cartId,
            purchaseIds: Array.isArray(order.purchaseIds) ? order.purchaseIds : [],
            synchronized: Boolean(order.synchronized),
            isDigital,
            originLabel: isDigital
                ? 'اقلام دیجیتال / دوره‌ها'
                : (group?.shippingOriginLabel || group?.shippingOriginId || 'مبدأ ارسال'),
            itemCount: Array.isArray(group?.items) ? group.items.length : (Array.isArray(order.purchaseIds) ? order.purchaseIds.length : 0),
            priceInNoor: group?.totals?.priceInNoor ?? null,
            shippingAmountInNoor: group?.totals?.shippingAmountInNoor ?? null,
        };
    });
}

function resolveBatchMessage(batch, phase) {
    if (phase === 'unknown') return 'وضعیت پرداخت هنوز مشخص نیست. نتیجه را دوباره بررسی کنید.';
    if (!batch) return null;
    if (phase === 'completed') return null;
    if (phase === 'paid_syncing') {
        return 'پرداخت و برداشت با موفقیت انجام شده است؛ تکمیل و تحویل سفارش‌ها در حال همگام‌سازی است. نیازی به پرداخت مجدد نیست.';
    }
    if (phase === 'paid_manual_review') {
        return 'پرداخت ثبت شده است، اما همگام‌سازی نهایی برخی سفارش‌ها نیازمند بررسی پشتیبانی است.';
    }
    if (phase === 'review' || batch.reasonCode === 'TOPUP_REVIEW') {
        return getBatchReasonMessage('TOPUP_REVIEW');
    }
    if (batch.isExceptionalConfirmation) {
        return getBatchReasonMessage('TOPUP_EXCEPTIONAL');
    }
    if (batch.reasonCode) {
        return getBatchReasonMessage(batch.reasonCode, 'وضعیت این خرید را از کیف نور و سفارش‌های من پیگیری کنید.');
    }
    if (phase === 'cancelled') {
        return batch.topUpStatus === 'Confirmed'
            ? 'انصراف ثبت شد؛ هیچ سفارشی ثبت نشده و اعتبار شارژشده در کیف پول نور شما محفوظ است.'
            : 'انصراف از این خرید ثبت شد و هیچ سفارشی ثبت نشده است.';
    }
    if (phase === 'expired') {
        return batch.topUpStatus === 'Confirmed'
            ? 'مهلت رزرو به پایان رسید؛ اعتبار شارژشده در کیف پول نور شما محفوظ است.'
            : 'مهلت رزرو اقلام به پایان رسید.';
    }
    if (phase === 'awaiting_topup') {
        return 'در انتظار تأیید پرداخت بانکی و نهایی‌سازی خودکار سفارش‌ها هستیم.';
    }
    if (phase === 'preparing') {
        return 'در حال بررسی و رزرو اقلام سبد خرید هستیم.';
    }
    if (phase === 'finalizing') {
        return 'پرداخت تأیید شد؛ در حال ثبت نهایی سفارش‌های مستقل هستیم.';
    }
    if (phase === 'ready') {
        return 'پیشنهاد قیمت آماده تأیید است. برای تکمیل خرید به سبد خرید بازگردید.';
    }
    if (batch.status === 'AwaitingTopUp' && batch.topUpStatus === 'Rejected') {
        return 'پرداخت بانکی تأیید نشد یا لغو شد؛ هیچ سفارشی ثبت نشده است.';
    }
    return 'تکمیل سفارش‌ها انجام نشد.';
}

/**
 * Strictly read-only result hook for ByeMoney CheckoutBatch (I17).
 * Only performs GET requests on load, return, refresh, or browser reopen.
 * Never triggers prepare, checkout, purchase, or pay automatically.
 */
export default function useBatchCheckoutResult({ batchId = '', topUpId = '' } = {}) {
    const sessionResult = useSafeSession() || { data: null, status: 'unauthenticated' };
    const { data: session, status: sessionStatus } = sessionResult;
    const userId = session?.user?.id || null;
    const jwt = session?.user?.jwt || null;

    const shouldActivate = Boolean(batchId) || Boolean(topUpId);

    const [state, setState] = useState(() => ({
        isBatchMode: Boolean(batchId),
        isProbing: !batchId && Boolean(topUpId),
        phase: batchId ? 'loading' : 'idle',
        batch: null,
        errorMessage: null,
        pollingTimedOut: false,
        isActionBusy: false,
    }));
    const [reloadToken, setReloadToken] = useState(0);

    const activeBatchRef = useRef(null);
    activeBatchRef.current = state.batch;
    const notifiedPaidRef = useRef(new Set());
    const reconciledCartRef = useRef(new Set());

    const applyPaidSideEffects = useCallback((batch) => {
        if (!batch || batch.status !== 'Paid' || !batch.batchId) return;
        const purchasedLines = extractPurchasedLines(batch);
        if (userId && purchasedLines.length > 0) {
            useCartStore.getState().completeBatch?.(userId, batch.batchId, purchasedLines);
        }
        if (!notifiedPaidRef.current.has(batch.batchId)) {
            notifiedPaidRef.current.add(batch.batchId);
            triggerLightUpdate();
            invalidateProfileCache();
            useOrdersStore.getState().invalidateOrders?.();
        }
        if (userId && batch.syncStatus !== 'CommitPending' && !reconciledCartRef.current.has(batch.batchId)) {
            reconciledCartRef.current.add(batch.batchId);
            const expectedSyncRevision = useCartStore.getState().cartSyncRevision;
            Promise.resolve()
                .then(() => fetchProfileCartData?.(true, userId))
                .then((profile) => {
                    if (!profile || String(useCartStore.getState().userId) !== String(userId)) return;
                    useCartStore.getState().applyServerCart?.(profile.cartData, { expectedSyncRevision, afterPurchase: true });
                    try { localStorage.setItem(SERVER_CART_EVENT_KEY, `${userId}:${Date.now()}:${Math.random()}`); } catch { /* storage unavailable */ }
                })
                .catch(() => {
                    // عدم دسترسی موقت به پروفایل نباید نمایش نتیجهٔ خرید را متوقف یا سبد سرور را بازنویسی کند.
                });
        }
    }, [userId]);

    useEffect(() => {
        if (!shouldActivate) {
            setState({
                isBatchMode: false,
                isProbing: false,
                phase: 'idle',
                batch: null,
                errorMessage: null,
                pollingTimedOut: false,
                isActionBusy: false,
            });
            return;
        }
        if (sessionStatus === 'loading') return;
        if (!jwt) {
            setState((prev) => ({
                ...prev,
                isProbing: false,
                ...(batchId ? { phase: 'unknown', errorMessage: 'برای مشاهده وضعیت خرید وارد حساب کاربری خود شوید.' } : { isBatchMode: false, phase: 'idle' }),
            }));
            return;
        }

        const controller = new AbortController();
        let timerId = null;

        const wait = (ms) => new Promise((resolve) => {
            timerId = setTimeout(resolve, ms);
        });

        const fetchBatch = async () => {
            if (batchId) {
                return getCheckoutBatch(batchId, controller.signal);
            }
            return getCheckoutBatchByTopUp(topUpId, controller.signal);
        };

        const run = async () => {
            setState((prev) => ({
                ...prev,
                isBatchMode: Boolean(batchId) || prev.isBatchMode,
                isProbing: !batchId && Boolean(topUpId) && !prev.isBatchMode,
                phase: prev.batch ? prev.phase : 'loading',
                errorMessage: null,
                pollingTimedOut: false,
            }));

            let batch;
            for (let attempt = 0; attempt < MAX_POLLS && !batch; attempt += 1) {
                try {
                    batch = await fetchBatch();
                } catch (error) {
                    if (controller.signal.aborted) return;
                    if (!batchId && topUpId && (error?.status === 404 || error?.code === 'BATCH_NOT_FOUND')) {
                        setState({
                            isBatchMode: false,
                            isProbing: false,
                            phase: 'idle',
                            batch: null,
                            errorMessage: null,
                            pollingTimedOut: false,
                            isActionBusy: false,
                        });
                        return;
                    }
                    setState((prev) => ({
                        ...prev,
                        isBatchMode: true,
                        isProbing: false,
                        phase: 'unknown',
                        errorMessage: 'دریافت نتیجه پرداخت فعلاً ممکن نیست. وضعیت را دوباره بررسی کنید یا به سبد خرید بازگردید.',
                        pollingTimedOut: attempt === MAX_POLLS - 1,
                    }));
                    if (attempt === MAX_POLLS - 1) return;
                    await wait(POLL_DELAY_MS);
                    if (controller.signal.aborted) return;
                }
            }

            if (controller.signal.aborted) return;

            for (let attempt = 0; attempt < MAX_POLLS; attempt += 1) {
                const phase = mapBatchToPhase(batch);
                const message = resolveBatchMessage(batch, phase);

                if (batch?.batchId && TERMINAL_BATCH_STATUSES.has(batch.status)) {
                    clearStoredBatchReferences(batch.batchId);
                }

                if (batch?.status === 'Paid') {
                    applyPaidSideEffects(batch);
                }

                setState((prev) => ({
                    ...prev,
                    isBatchMode: true,
                    isProbing: false,
                    phase,
                    batch,
                    errorMessage: message,
                    pollingTimedOut: false,
                }));

                if (!isBatchPollingNeeded(batch)) {
                    return;
                }

                if (attempt === MAX_POLLS - 1) {
                    setState((prev) => ({
                        ...prev,
                        pollingTimedOut: true,
                    }));
                    return;
                }

                await wait(POLL_DELAY_MS);
                if (controller.signal.aborted) return;

                try {
                    batch = await getCheckoutBatch(batch.batchId, controller.signal);
                } catch {
                    if (controller.signal.aborted) return;
                    // خطای موقت شبکه در خواندن وضعیت باعث خطای نهایی یا اجرای مجدد خرید نمی‌شود.
                }
            }
        };

        void run();

        return () => {
            controller.abort();
            if (timerId) clearTimeout(timerId);
        };
    }, [shouldActivate, batchId, topUpId, jwt, sessionStatus, reloadToken, applyPaidSideEffects]);

    const refresh = useCallback(() => {
        setReloadToken((n) => n + 1);
    }, []);

    const cancelBatch = useCallback(async () => {
        const batch = activeBatchRef.current;
        if (!batch?.batchId || !['Preparing', 'Ready'].includes(batch.status)) return;
        setState((prev) => ({ ...prev, isActionBusy: true }));
        try {
            const { batch: updated } = await cancelCheckoutBatch(batch.batchId);
            if (updated?.status === 'Cancelled') {
                clearStoredBatchReferences(batch.batchId);
            }
            const phase = mapBatchToPhase(updated);
            setState((prev) => ({
                ...prev,
                isActionBusy: false,
                batch: updated,
                phase,
                errorMessage: resolveBatchMessage(updated, phase),
            }));
        } catch (error) {
            setState((prev) => ({
                ...prev,
                isActionBusy: false,
                errorMessage: buyerFacingText(error?.message, error?.code) || 'انصراف از این خرید ممکن نیست.',
            }));
        }
    }, []);

    const orders = useMemo(() => buildOrderViews(state.batch), [state.batch]);
    const quoteGroups = useMemo(
        () => (Array.isArray(state.batch?.quote?.groups) ? state.batch.quote.groups : []),
        [state.batch],
    );

    return {
        ...state,
        orders,
        quoteGroups,
        refresh,
        cancelBatch,
    };
}
