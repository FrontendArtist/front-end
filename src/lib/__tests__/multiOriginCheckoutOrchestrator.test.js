jest.mock('@/lib/courseCartApi', () => ({
    prepareCourseCart: jest.fn(),
    purchaseCourseCart: jest.fn(),
}));

jest.mock('@/lib/checkoutBatchApi', () => ({
    createCheckoutBatch: jest.fn(),
    patchCheckoutBatch: jest.fn().mockResolvedValue({}),
}));

jest.mock('@/lib/client/paymentConnection', () => ({
    ensurePaymentConnection: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/lib/client/profileClientApi', () => ({
    invalidateProfileCache: jest.fn(),
}));

jest.mock('@/store/useLightStore', () => ({
    triggerLightUpdate: jest.fn(),
}));

jest.mock('@/store/useOrdersStore', () => ({
    useOrdersStore: { getState: () => ({ invalidateOrders: jest.fn() }) },
}));

import { prepareCourseCart, purchaseCourseCart } from '@/lib/courseCartApi';
import { patchCheckoutBatch } from '@/lib/checkoutBatchApi';
import { useCartStore } from '@/store/useCartStore';
import { finalizeCheckoutBatch } from '../multiOriginCheckoutOrchestrator';

describe('multiOriginCheckoutOrchestrator', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        useCartStore.setState({
            items: [
                { id: 'p1', documentId: 'p1', type: 'product', quantity: 1, price: 100 },
                { id: 'p2', documentId: 'p2', type: 'product', quantity: 1, price: 200 },
            ],
            appliedCoupon: { code: 'SAVE10', discountAmount: 20 },
        });
    });

    it('sequentially prepares and purchases every group, prunes cart items, and deduplicates concurrent StrictMode calls', async () => {
        prepareCourseCart.mockResolvedValue({});
        purchaseCourseCart.mockResolvedValue({});

        const batch = {
            batchId: 'batch-1',
            groups: [
                {
                    groupKey: 'origin:tabriz',
                    cartId: 'cart-1',
                    isDigital: false,
                    originLabel: 'تبریز',
                    couponCodeForByeMoney: 'SAVE10',
                    items: [{ externalId: 'p1', type: 'product', quantity: 1 }],
                    status: 'pending',
                },
                {
                    groupKey: 'origin:ramsar',
                    cartId: 'cart-2',
                    isDigital: false,
                    originLabel: 'رامسر',
                    couponCodeForByeMoney: null,
                    items: [{ externalId: 'p2', type: 'product', quantity: 1 }],
                    status: 'pending',
                },
            ],
        };

        const [r1, r2] = await Promise.all([
            finalizeCheckoutBatch({ batch, jwt: 'jwt-1' }),
            finalizeCheckoutBatch({ batch, jwt: 'jwt-1' }),
        ]);

        expect(r1.status).toBe('completed');
        expect(r2).toBe(r1);
        expect(prepareCourseCart).toHaveBeenCalledTimes(2);
        expect(purchaseCourseCart).toHaveBeenCalledTimes(2);
        expect(patchCheckoutBatch).toHaveBeenCalledTimes(2);
        expect(useCartStore.getState().items).toHaveLength(0);
        expect(useCartStore.getState().appliedCoupon).toBeNull();
    });

    it('stops on mid-loop failure, returns partial_failure, and keeps unpaid group items in cart', async () => {
        prepareCourseCart
            .mockResolvedValueOnce({})
            .mockRejectedValueOnce(new Error('موجودی کالا به پایان رسیده است'));
        purchaseCourseCart.mockResolvedValueOnce({});

        const batch = {
            batchId: 'batch-2',
            groups: [
                {
                    groupKey: 'origin:tabriz',
                    cartId: 'cart-1',
                    isDigital: false,
                    items: [{ externalId: 'p1', type: 'product', quantity: 1 }],
                    status: 'pending',
                },
                {
                    groupKey: 'origin:ramsar',
                    cartId: 'cart-2',
                    isDigital: false,
                    items: [{ externalId: 'p2', type: 'product', quantity: 1 }],
                    status: 'pending',
                },
            ],
        };

        const result = await finalizeCheckoutBatch({ batch, jwt: 'jwt-1' });
        expect(result.status).toBe('partial_failure');
        expect(result.paidGroups).toHaveLength(1);
        expect(result.failedGroup.groupKey).toBe('origin:ramsar');
        expect(useCartStore.getState().items).toHaveLength(1);
        expect(useCartStore.getState().items[0].id).toBe('p2');
    });
});
