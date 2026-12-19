import { useCartStore } from '../useCartStore';

describe('useCartStore completeBatch & syncItemOrigins', () => {
    beforeEach(() => {
        useCartStore.setState({
            userId: 7,
            items: [
                { id: 'p1', documentId: 'p1', type: 'product', quantity: 3, price: 100 },
                { id: 'p2', documentId: 'p2', type: 'product', quantity: 1, price: 200 },
                { id: 'c1', documentId: 'c1', type: 'course', quantity: 1, price: 150 },
                { id: 'p-new', documentId: 'p-new', type: 'product', quantity: 1, price: 80 },
            ],
            appliedCoupon: { code: 'SAVE10', discountAmount: 20 },
            processedOrders: {},
        });
    });

    it('removes only purchased quantities, keeps newly added items, and is idempotent per batchId', () => {
        const lines = [
            { type: 'product', externalId: 'p1', quantity: 2 },
            { type: 'product', externalId: 'p2', quantity: 1 },
            { type: 'course', externalId: 'c1', quantity: 1 },
        ];

        const first = useCartStore.getState().completeBatch(7, 'batch-1', lines);
        expect(first).toBe(true);
        expect(useCartStore.getState().items).toEqual([
            expect.objectContaining({ id: 'p1', quantity: 1 }),
            expect.objectContaining({ id: 'p-new', quantity: 1 }),
        ]);
        // Coupon marked pending for remaining items instead of blindly staying discounted
        expect(useCartStore.getState().appliedCoupon).toEqual({ code: 'SAVE10', pending: true });

        // Refresh / second call with same batchId must NOT remove the remaining unit of p1
        const second = useCartStore.getState().completeBatch(7, 'batch-1', lines);
        expect(second).toBe(false);
        expect(useCartStore.getState().items).toEqual([
            expect.objectContaining({ id: 'p1', quantity: 1 }),
            expect.objectContaining({ id: 'p-new', quantity: 1 }),
        ]);
    });

    it('syncs product shipping origins without throwing ReferenceError', () => {
        useCartStore.getState().syncItemOrigins({
            p1: { id: 'tabriz', label: 'تبریز' },
            p2: { id: 'ramsar', label: 'رامسر' },
        });
        const p1 = useCartStore.getState().items.find((i) => i.id === 'p1');
        const p2 = useCartStore.getState().items.find((i) => i.id === 'p2');
        expect(p1.shippingOrigin).toEqual({ id: 'tabriz', label: 'تبریز' });
        expect(p2.shippingOrigin).toEqual({ id: 'ramsar', label: 'رامسر' });
    });
});
