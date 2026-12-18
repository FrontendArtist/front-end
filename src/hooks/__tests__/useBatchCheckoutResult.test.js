import { renderHook, act, waitFor } from '@testing-library/react';

jest.mock('next-auth/react', () => ({
    useSession: () => ({ data: { user: { jwt: 'jwt-1' } }, status: 'authenticated' }),
}));

jest.mock('@/lib/courseCheckoutApi', () => ({
    getTopUpCheckout: jest.fn(),
}));

jest.mock('@/lib/checkoutBatchApi', () => ({
    getCheckoutBatch: jest.fn(),
    patchCheckoutBatch: jest.fn(),
}));

jest.mock('@/lib/multiOriginCheckoutOrchestrator', () => ({
    finalizeCheckoutBatch: jest.fn(),
}));

import { getCheckoutBatch, patchCheckoutBatch } from '@/lib/checkoutBatchApi';
import { finalizeCheckoutBatch } from '@/lib/multiOriginCheckoutOrchestrator';
import useBatchCheckoutResult from '../useBatchCheckoutResult';

describe('useBatchCheckoutResult', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('auto-registers all orders when all groups are available', async () => {
        const batch = {
            batchId: 'batch-1',
            status: 'pending',
            groups: [
                { groupKey: 'origin:tabriz', cartId: 'c1', status: 'pending', priceInNoor: 100 },
                { groupKey: 'origin:ramsar', cartId: 'c2', status: 'pending', priceInNoor: 200 },
            ],
            availability: { allAvailable: true, unavailableItems: [], availableGroupKeys: ['origin:tabriz', 'origin:ramsar'] },
        };
        getCheckoutBatch.mockResolvedValue(batch);
        finalizeCheckoutBatch.mockResolvedValue({ status: 'completed', paidGroups: batch.groups });

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-1' }));

        await waitFor(() => expect(result.current.phase).toBe('completed'));
        expect(finalizeCheckoutBatch).toHaveBeenCalledTimes(1);
        expect(result.current.paidGroups).toHaveLength(2);
    });

    it('pauses in needs_decision when an item is out of stock and allows registering available or cancelling', async () => {
        const batch = {
            batchId: 'batch-2',
            status: 'awaiting_topup',
            groups: [
                { groupKey: 'origin:tabriz', cartId: 'c1', status: 'pending', priceInNoor: 100 },
                { groupKey: 'origin:ramsar', cartId: 'c2', status: 'pending', priceInNoor: 200 },
            ],
            availability: {
                allAvailable: false,
                unavailableItems: [{ externalId: 'p2', type: 'product', title: 'کالای رامسر', originLabel: 'رامسر' }],
                availableGroupKeys: ['origin:tabriz'],
            },
        };
        getCheckoutBatch.mockResolvedValue(batch);

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-2' }));

        await waitFor(() => expect(result.current.phase).toBe('needs_decision'));
        expect(finalizeCheckoutBatch).not.toHaveBeenCalled();
        expect(result.current.availableGroups).toHaveLength(1);
        expect(result.current.unavailableItems).toHaveLength(1);

        // User chooses to register remaining available shipment
        const skippedBatch = {
            ...batch,
            groups: [
                { groupKey: 'origin:tabriz', cartId: 'c1', status: 'pending', priceInNoor: 100 },
                { groupKey: 'origin:ramsar', cartId: 'c2', status: 'skipped', priceInNoor: 200 },
            ],
        };
        patchCheckoutBatch.mockResolvedValue(skippedBatch);
        finalizeCheckoutBatch.mockResolvedValue({ status: 'completed', paidGroups: [skippedBatch.groups[0]] });

        await act(async () => {
            await result.current.confirmRegisterAvailable();
        });

        expect(patchCheckoutBatch).toHaveBeenCalledWith('batch-2', expect.objectContaining({ action: 'skip_unavailable' }));
        expect(result.current.phase).toBe('completed');
        expect(result.current.paidGroups).toHaveLength(1);
    });

    it('cancels entire batch when user declines partial registration', async () => {
        const batch = {
            batchId: 'batch-3',
            status: 'awaiting_topup',
            groups: [{ groupKey: 'origin:tabriz', cartId: 'c1', status: 'pending', priceInNoor: 100 }],
            availability: {
                allAvailable: false,
                unavailableItems: [{ externalId: 'p1', type: 'product', title: 'کالای تبریز' }],
                availableGroupKeys: [],
            },
        };
        getCheckoutBatch.mockResolvedValue(batch);
        patchCheckoutBatch.mockResolvedValue({ ...batch, status: 'cancelled' });

        const { result } = renderHook(() => useBatchCheckoutResult({ batchId: 'batch-3' }));
        await waitFor(() => expect(result.current.phase).toBe('needs_decision'));

        await act(async () => {
            await result.current.cancelRemainingBatch();
        });

        expect(patchCheckoutBatch).toHaveBeenCalledWith('batch-3', { action: 'cancel' });
        expect(result.current.phase).toBe('cancelled');
        expect(finalizeCheckoutBatch).not.toHaveBeenCalled();
    });
});
