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
            cartRevision: 2,
            pendingCartSync: false,
            pendingBaseItems: null,
            cartSyncRevision: 0,
        });
    });

    it('removes only purchased quantities, keeps newly added items, does not mark pendingCartSync, and is idempotent per batchId', () => {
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
        expect(useCartStore.getState().pendingCartSync).toBe(false);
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

    it('applyServerCart adopts newer revision, preserves server null clear, and guards in-flight local edits', () => {
        // Newer server revision overrides stale local cart and clears pendingCartSync
        useCartStore.setState({ pendingCartSync: true, cartRevision: 2 });
        const appliedNewer = useCartStore.getState().applyServerCart({
            state: { items: [{ id: 'p-srv', documentId: 'p-srv', type: 'product', quantity: 2, price: 90 }] },
            version: 3,
            revision: 3,
        });
        expect(appliedNewer).toEqual({ applied: true, revision: 3 });
        expect(useCartStore.getState().cartRevision).toBe(3);
        expect(useCartStore.getState().pendingCartSync).toBe(false);
        expect(useCartStore.getState().items).toEqual([
            expect.objectContaining({ id: 'p-srv', quantity: 2 }),
        ]);

        // Older or equal revision does not overwrite local cart
        const ignoredOlder = useCartStore.getState().applyServerCart({
            state: { items: [{ id: 'p-old', documentId: 'p-old', type: 'product', quantity: 1, price: 10 }] },
            revision: 3,
        });
        expect(ignoredOlder.applied).toBe(false);
        expect(useCartStore.getState().items[0].id).toBe('p-srv');

        // Server cleared cart to null clears previously synced local cart when not dirty
        const cleared = useCartStore.getState().applyServerCart(null);
        expect(cleared).toEqual({ applied: true, revision: null, cleared: true });
        expect(useCartStore.getState().items).toEqual([]);
        expect(useCartStore.getState().cartRevision).toBeNull();
        expect(useCartStore.getState().pendingCartSync).toBe(false);

        // Local mutation during fetch prevents overwriting new item
        const syncRevBefore = useCartStore.getState().cartSyncRevision;
        useCartStore.getState().addItem({ id: 'p-local', documentId: 'p-local', type: 'product', price: 40 });
        const blocked = useCartStore.getState().applyServerCart(
            { state: { items: [] }, revision: 9 },
            { expectedSyncRevision: syncRevBefore },
        );
        expect(blocked).toEqual({ applied: true, revision: 9 });
        expect(useCartStore.getState().items.map((i) => i.id)).toEqual(['p-local']);
    });

    it('persists cartRevision separately from Zustand schema version', () => {
        const persisted = useCartStore.persist.getOptions().partialize(useCartStore.getState());
        expect(persisted.cartRevision).toBe(2);
        expect(useCartStore.persist.getOptions().version).toBe(3);
    });

    it('preserves single-origin completeOrder behavior', () => {
        const first = useCartStore.getState().completeOrder(7, 'order-1', [{ productId: 'p2', quantity: 1 }]);
        expect(first).toBe(true);
        expect(useCartStore.getState().processedOrders['7:order-1']).toBe(true);
        expect(useCartStore.getState().appliedCoupon).toBeNull();
        expect(useCartStore.getState().pendingCartSync).toBe(true);
        expect(useCartStore.getState().completeOrder(7, 'order-1', [{ productId: 'p2', quantity: 1 }])).toBe(false);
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
