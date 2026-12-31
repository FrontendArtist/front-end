import { renderHook, act, waitFor } from '@testing-library/react';

jest.mock('next-auth/react', () => ({
    useSession: () => ({ data: { user: { id: 7, jwt: 'jwt-1' } }, status: 'authenticated' }),
}));

jest.mock('@/lib/checkoutBatchApi', () => ({
    getCheckoutBatch: jest.fn(),
    getCheckoutBatchByTopUp: jest.fn(),
    cancelCheckoutBatch: jest.fn(),
    clearStoredBatchReferences: jest.fn(),
    extractPurchasedLines: jest.requireActual('@/lib/checkoutBatchApi').extractPurchasedLines,
    getBatchReasonMessage: jest.requireActual('@/lib/checkoutBatchApi').getBatchReasonMessage,
    isBatchPollingNeeded: jest.requireActual('@/lib/checkoutBatchApi').isBatchPollingNeeded,
    TERMINAL_BATCH_STATUSES: jest.requireActual('@/lib/checkoutBatchApi').TERMINAL_BATCH_STATUSES,
}));

jest.mock('@/lib/client/profileClientApi', () => ({
    invalidateProfileCache: jest.fn(),
    fetchProfileCartData: jest.fn(),
}));

jest.mock('@/store/useLightStore', () => ({
    triggerLightUpdate: jest.fn(),
}));

jest.mock('@/store/useOrdersStore', () => ({
    useOrdersStore: { getState: () => ({ invalidateOrders: jest.fn() }) },
}));

import {
    cancelCheckoutBatch,
    clearStoredBatchReferences,
    getCheckoutBatch,
    getCheckoutBatchByTopUp,
} from '@/lib/checkoutBatchApi';
import { fetchProfileCartData } from '@/lib/client/profileClientApi';
import { useCartStore } from '@/store/useCartStore';
import useBatchCheckoutResult from '../useBatchCheckoutResult';

const paidBatch = {
    batchId: 'batch-1',
    status: 'Paid',
    syncStatus: 'Synced',
    reasonCode: null,
    quoteVersion: 'qv-1',
    quote: {
        couponCode: null,
        addressVersion: 'v1',
        groups: [
            {
                groupKey: 'origin:tabriz',
                shippingOriginId: 'tabriz',
                shippingOriginLabel: 'تبریز',
                items: [{ type: 'product', externalId: 'p1', quantity: 1, basePriceInNoor: 100, itemDiscountInNoor: 0, couponDiscountInNoor: 0, priceInNoor: 100 }],
                totals: { originalTotalInNoor: 100, itemDiscountInNoor: 0, couponDiscountInNoor: 0, shippingAmountInNoor: 10, priceInNoor: 110 },
            },
            {
                groupKey: 'origin:ramsar',
                shippingOriginId: 'ramsar',
                shippingOriginLabel: 'رامسر',
                items: [{ type: 'product', externalId: 'p2', quantity: 1, basePriceInNoor: 200, itemDiscountInNoor: 0, couponDiscountInNoor: 0, priceInNoor: 200 }],
                totals: { originalTotalInNoor: 200, itemDiscountInNoor: 0, couponDiscountInNoor: 0, shippingAmountInNoor: 20, priceInNoor: 220 },
            },
        ],
        totals: { originalTotalInNoor: 300, itemDiscountInNoor: 0, couponDiscountInNoor: 0, shippingAmountInNoor: 30, priceInNoor: 330 },
    },
    orders: [
        { groupKey: 'origin:tabriz', cartId: 'c1', purchaseIds: ['pu-1'], synchronized: true },
        { groupKey: 'origin:ramsar', cartId: 'c2', purchaseIds: ['pu-2'], synchronized: true },
    ],
};

describe('useBatchCheckoutResult (read-only I17)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        fetchProfileCartData.mockResolvedValue({ cartData: null });
        useCartStore.setState({
            userId: 7,
            items: [
                { id: 'p1', documentId: 'p1', type: 'product', quantity: 1, price: 100 },
                { id: 'p2', documentId: 'p2', type: 'product', quantity: 1, price: 200 },
                { id: 'p3', documentId: 'p3', type: 'product', quantity: 1, price: 50 },
            ],
            processedOrders: {},
            appliedCoupon: null,
            cartRevision: null,
            pendingCartSync: false,
        });
    });

    it('reads Paid batch via GET, shows independent orders, and removes only purchased items', async () => {
        getCheckoutBatch.mockResolvedValue(paidBatch);

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-1' }));

        await waitFor(() => expect(result.current.phase).toBe('completed'));
        expect(getCheckoutBatch).toHaveBeenCalledTimes(1);
        expect(cancelCheckoutBatch).not.toHaveBeenCalled();
        expect(result.current.orders).toHaveLength(2);
        expect(result.current.orders[0]).toMatchObject({ cartId: 'c1', originLabel: 'تبریز', synchronized: true, priceInNoor: 110 });
        expect(result.current.orders[1]).toMatchObject({ cartId: 'c2', originLabel: 'رامسر', synchronized: true, priceInNoor: 220 });
        // Newly added item p3 must stay in cart
        expect(useCartStore.getState().items.map((i) => i.id)).toEqual(['p3']);
    });

    it('retries a failed first lookup by top-up without reporting payment failure', async () => {
        jest.useFakeTimers();
        try {
            getCheckoutBatchByTopUp.mockRejectedValueOnce(Object.assign(new Error('unavailable'), { status: 503 }))
                .mockResolvedValueOnce({ ...paidBatch, status: 'AwaitingTopUp', topUpStatus: 'Pending', orders: [] });
            getCheckoutBatch.mockResolvedValue(paidBatch);
            const { result } = renderHook(() => useBatchCheckoutResult({ topUpId: 'topup-1' }));
            await act(async () => {});
            expect(result.current.phase).toBe('unknown');
            await act(async () => { jest.advanceTimersByTime(2000); });
            expect(result.current.phase).toBe('awaiting_topup');
            await act(async () => { jest.advanceTimersByTime(2000); });
            expect(result.current.phase).toBe('completed');
            expect(cancelCheckoutBatch).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });

    it('displays paid_syncing when Paid with CommitPending without claiming failure', async () => {
        const syncingBatch = {
            ...paidBatch,
            batchId: 'batch-sync',
            syncStatus: 'CommitPending',
            orders: paidBatch.orders.map((o) => ({ ...o, synchronized: false })),
        };
        const syncedBatch = { ...paidBatch, batchId: 'batch-sync', syncStatus: 'Synced' };
        getCheckoutBatch
            .mockResolvedValueOnce(syncingBatch)
            .mockResolvedValueOnce(syncedBatch);

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-sync' }));

        await waitFor(() => expect(result.current.phase).toBe('paid_syncing'));
        expect(result.current.errorMessage).toContain('نیازی به پرداخت مجدد نیست');
        await waitFor(() => expect(result.current.phase).toBe('completed'), { timeout: 4000 });
    });

    it('shows manual review notice when Paid with ManualReview and stops polling', async () => {
        getCheckoutBatch.mockResolvedValue({
            ...paidBatch,
            batchId: 'batch-mr',
            syncStatus: 'ManualReview',
            orders: paidBatch.orders.map((o) => ({ ...o, synchronized: false })),
        });

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-mr' }));
        await waitFor(() => expect(result.current.phase).toBe('paid_manual_review'));
        expect(getCheckoutBatch).toHaveBeenCalledTimes(1);
    });

    it('falls back to idle (non-batch mode) when by-topup returns 404', async () => {
        const notFound = new Error('not found');
        notFound.status = 404;
        notFound.code = 'BATCH_NOT_FOUND';
        getCheckoutBatchByTopUp.mockRejectedValue(notFound);

        const { result } = renderHook(() => useBatchCheckoutResult({ topUpId: 'topup-normal' }));
        await waitFor(() => expect(result.current.isProbing).toBe(false));
        expect(result.current.isBatchMode).toBe(false);
        expect(result.current.phase).toBe('idle');
    });

    it('resolves batch via by-topup and displays Review without deleting cart items', async () => {
        getCheckoutBatchByTopUp.mockResolvedValue({
            batchId: 'batch-rev',
            status: 'Review',
            reasonCode: 'TOPUP_REVIEW',
            syncStatus: 'None',
            topUpRequestId: 'topup-rev',
            topUpStatus: 'UnderReview',
            isExceptionalConfirmation: false,
            orders: [],
            quote: null,
        });

        const { result } = renderHook(() => useBatchCheckoutResult({ topUpId: 'topup-rev' }));
        await waitFor(() => expect(result.current.phase).toBe('review'));
        expect(result.current.isBatchMode).toBe(true);
        expect(useCartStore.getState().items).toHaveLength(3);
    });

    it('allows explicit cancel only when status is Ready or Preparing', async () => {
        const ready = {
            batchId: 'batch-ready',
            status: 'Ready',
            syncStatus: 'None',
            quoteVersion: 'qv-1',
            orders: [],
            quote: paidBatch.quote,
        };
        getCheckoutBatch.mockResolvedValue(ready);
        cancelCheckoutBatch.mockResolvedValue({
            status: 200,
            batch: { ...ready, status: 'Cancelled' },
        });

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-ready' }));
        await waitFor(() => expect(result.current.phase).toBe('ready'));

        await act(async () => {
            await result.current.cancelBatch();
        });

        expect(cancelCheckoutBatch).toHaveBeenCalledWith('batch-ready');
        expect(clearStoredBatchReferences).toHaveBeenCalledWith('batch-ready');
        expect(result.current.phase).toBe('cancelled');
    });

    it('shows Failed with reason and leaves cart untouched', async () => {
        getCheckoutBatch.mockResolvedValue({
            batchId: 'batch-failed',
            status: 'Failed',
            reasonCode: 'INSUFFICIENT_BALANCE',
            syncStatus: 'None',
            topUpStatus: 'Confirmed',
            orders: [],
            quote: paidBatch.quote,
        });

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-failed' }));
        await waitFor(() => expect(result.current.phase).toBe('failed'));
        expect(clearStoredBatchReferences).toHaveBeenCalledWith('batch-failed');
        expect(result.current.errorMessage).toContain('موجودی کیف نور');
        expect(useCartStore.getState().items).toHaveLength(3);
    });

    it('treats AwaitingTopUp with Rejected topUpStatus as failed instead of pending bank verification', async () => {
        getCheckoutBatchByTopUp.mockResolvedValue({
            batchId: 'batch-rejected-topup',
            status: 'AwaitingTopUp',
            syncStatus: 'None',
            topUpRequestId: 'topup-rejected',
            topUpStatus: 'Rejected',
            orders: [],
            quote: paidBatch.quote,
        });

        const { result } = renderHook(() => useBatchCheckoutResult({ topUpId: 'topup-rejected' }));
        await waitFor(() => expect(result.current.phase).toBe('failed'));
        expect(result.current.errorMessage).toContain('پرداخت بانکی تأیید نشد یا لغو شد');
        expect(useCartStore.getState().items).toHaveLength(3);
    });

    it('reconciles with newer server cartData.revision after Paid to preserve items and surplus added on another device', async () => {
        useCartStore.setState({
            userId: 7,
            items: [
                { id: 'p1', documentId: 'p1', type: 'product', quantity: 1, price: 100 },
                { id: 'p2', documentId: 'p2', type: 'product', quantity: 1, price: 200 },
            ],
            cartRevision: 2,
            pendingCartSync: false,
            processedOrders: {},
        });
        getCheckoutBatch.mockResolvedValue(paidBatch);
        fetchProfileCartData.mockResolvedValue({
            cartData: {
                state: {
                    items: [
                        { id: 'p1', documentId: 'p1', type: 'product', quantity: 2, price: 100 },
                        { id: 'p-other-device', documentId: 'p-other-device', type: 'product', quantity: 1, price: 75 },
                    ],
                },
                version: 3,
                revision: 3,
            },
        });

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-1' }));

        await waitFor(() => expect(result.current.phase).toBe('completed'));
        await waitFor(() => expect(useCartStore.getState().cartRevision).toBe(3));
        expect(fetchProfileCartData).toHaveBeenCalledWith(true, 7);
        expect(useCartStore.getState().items).toEqual([
            expect.objectContaining({ id: 'p1', quantity: 2 }),
            expect.objectContaining({ id: 'p-other-device', quantity: 1 }),
        ]);
        expect(useCartStore.getState().pendingCartSync).toBe(false);
    });

    it('waits until syncStatus leaves CommitPending before reconciling server cartData', async () => {
        const syncingBatch = {
            ...paidBatch,
            batchId: 'batch-sync-wait',
            syncStatus: 'CommitPending',
            orders: paidBatch.orders.map((o) => ({ ...o, synchronized: false })),
        };
        const syncedBatch = { ...paidBatch, batchId: 'batch-sync-wait', syncStatus: 'Synced' };
        getCheckoutBatch
            .mockResolvedValueOnce(syncingBatch)
            .mockResolvedValueOnce(syncedBatch);
        fetchProfileCartData.mockResolvedValue({
            cartData: {
                state: { items: [{ id: 'p3', documentId: 'p3', type: 'product', quantity: 1, price: 50 }] },
                revision: 4,
            },
        });

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-sync-wait' }));

        await waitFor(() => expect(result.current.phase).toBe('paid_syncing'));
        expect(fetchProfileCartData).not.toHaveBeenCalled();

        await waitFor(() => expect(result.current.phase).toBe('completed'), { timeout: 4000 });
        await waitFor(() => expect(fetchProfileCartData).toHaveBeenCalledTimes(1));
        expect(useCartStore.getState().cartRevision).toBe(4);
    });

    it('keeps unknown/awaiting_topup (never failed) across a 20s transient error and delay before completing', async () => {
        jest.useFakeTimers();
        const awaitingBatch = {
            ...paidBatch,
            batchId: 'batch-delay-20s',
            status: 'AwaitingTopUp',
            topUpStatus: 'Pending',
            syncStatus: 'NotStarted',
            orders: [],
        };
        const completedBatch = { ...paidBatch, batchId: 'batch-delay-20s', syncStatus: 'Synced' };

        getCheckoutBatch.mockRejectedValueOnce(new Error('temporary 502'));
        for (let i = 0; i < 9; i += 1) {
            getCheckoutBatch.mockResolvedValueOnce(awaitingBatch);
        }
        getCheckoutBatch.mockResolvedValueOnce(completedBatch);
        fetchProfileCartData.mockResolvedValue({ cartData: { state: { items: [] }, revision: 5 } });

        try {
            const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-delay-20s' }));
            await act(async () => {});
            expect(result.current.phase).toBe('unknown');

            for (let i = 0; i < 9; i += 1) {
                await act(async () => { jest.advanceTimersByTime(2000); });
                expect(result.current.phase).toBe('awaiting_topup');
            }

            await act(async () => { jest.advanceTimersByTime(2000); });
            expect(result.current.phase).toBe('completed');
        } finally {
            jest.useRealTimers();
        }
    });
});
