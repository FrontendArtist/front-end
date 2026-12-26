import { rebaseCartItems, saveGuestEdit, GUEST_CART_KEY } from '@/lib/cartSyncMerge';
import { useCartStore } from '@/store/useCartStore';
const p = (id, quantity = 1) => ({ id, type: 'product', quantity, price: 10 });

test('different tab additions survive reverse arrival; same product increments', () => {
    expect(rebaseCartItems([], [p('a')], [p('b')])).toEqual([p('b'), p('a')]);
    expect(rebaseCartItems([p('a')], [p('a', 2)], [p('a', 2)])).toEqual([p('a', 3)]);
});
test('removal or paid prune is not undone by stale quantity change', () => {
    expect(rebaseCartItems([p('a')], [p('a', 2), p('b')], [])).toEqual([p('b')]);
    expect(rebaseCartItems([p('a')], [], [p('a'), p('b')])).toEqual([p('b')]);
});
test('two guest edits use the latest shared snapshot', async () => {
    localStorage.removeItem(GUEST_CART_KEY);
    await Promise.all([saveGuestEdit([], [p('a')]), saveGuestEdit([], [p('b')])]);
    expect(JSON.parse(localStorage.getItem(GUEST_CART_KEY))).toEqual([p('a'), p('b')]);
});
test('server conflict rebases pending changes, then acknowledgement retains edit made during request', () => {
    useCartStore.setState({ userId: 7, items: [p('a')], pendingCartSync: true, pendingBaseItems: [], cartRevision: 2 });
    useCartStore.getState().applyServerCart({ revision: 3, state: { items: [p('b')] } });
    expect(useCartStore.getState().items).toEqual([p('b'), p('a')]);
    const sent = useCartStore.getState();
    useCartStore.getState().removeItem('b', 'product');
    useCartStore.getState().acknowledgeCartSave(sent.items, sent.cartSyncRevision, { revision: 4, state: { items: sent.items } });
    expect(useCartStore.getState().items).toEqual([p('a')]);
    expect(useCartStore.getState().pendingCartSync).toBe(true);
    expect(useCartStore.getState().cartRevision).toBe(4);
});

test('pending addition survives paid batch pruning without subtracting twice', () => {
    useCartStore.setState({ userId: 7, items: [p('a', 3), p('new')], pendingCartSync: true,
        pendingBaseItems: [p('a', 3)], needsServerRebase: false, pendingPurchaseLines: [], cartRevision: 5, processedOrders: {} });
    useCartStore.getState().completeBatch(7, 'batch', [{ externalId: 'a', type: 'product', quantity: 2 }]);
    expect(useCartStore.getState().items).toEqual([p('a'), p('new')]);
    expect(useCartStore.getState().needsServerRebase).toBe(true);
    useCartStore.getState().applyServerCart({ revision: 6, state: { items: [p('a')] } }, { afterPurchase: true });
    expect(useCartStore.getState().items).toEqual([p('a'), p('new')]);
    expect(useCartStore.getState().pendingCartSync).toBe(true);
    expect(useCartStore.getState().needsServerRebase).toBe(false);
});

test('guest cart writes request the same exclusive browser lock', async () => {
    localStorage.removeItem(GUEST_CART_KEY);
    let tail = Promise.resolve();
    const request = jest.fn((name, work) => { const next = tail.then(work); tail = next.catch(() => {}); return next; });
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    try {
        await Promise.all([saveGuestEdit([], [p('x')]), saveGuestEdit([], [p('y')])]);
        expect(request).toHaveBeenCalledTimes(2);
        expect(request.mock.calls.map(call => call[0])).toEqual([GUEST_CART_KEY, GUEST_CART_KEY]);
        expect(JSON.parse(localStorage.getItem(GUEST_CART_KEY))).toEqual([p('x'), p('y')]);
    } finally { delete navigator.locks; }
});
