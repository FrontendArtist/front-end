import { act, renderHook, waitFor } from '@testing-library/react';
import useCartSync from './useCartSync';
import useCompletedOrderCart from './useCompletedOrderCart';
import { useCartStore } from '@/store/useCartStore';
import { useOrdersStore } from '@/store/useOrdersStore';
import { fetchProfileCartData, updateProfileCartData } from '@/lib/client/profileClientApi';

let mockSession = { data: { user: { id: 7 } }, status: 'authenticated' };
jest.mock('next-auth/react', () => ({ useSession: () => mockSession }));
jest.mock('@/lib/client/profileClientApi', () => ({
    fetchProfileCartData: jest.fn(), updateProfileCartData: jest.fn().mockResolvedValue({}), invalidateProfileCache: jest.fn(),
}));
const course = { id: 8, type: 'course' };
const chapter = { id: 'chapter-2', chapterId: 2, courseId: 8, type: 'chapter' };
const otherChapter = { id: 'chapter-3', chapterId: 3, courseId: 8, type: 'chapter' };

beforeEach(() => {
    jest.clearAllMocks();
    mockSession = { data: { user: { id: 7 } }, status: 'authenticated' };
    useCartStore.setState({ items: [], hydratedUserId: null, processedOrders: {}, userId: 7, pendingCartSync: false, pendingBaseItems: null, needsServerRebase: false, pendingPurchaseLines: [], cartWriteInFlight: null, deferredServerCart: null, cartSyncRevision: 0, cartRevision: null });
    useOrdersStore.setState({ userId: '7', hasFetched: true, orders: [] });
});
afterEach(() => jest.useRealTimers());

test('محصول تکراری دریافتی از پروفایل ادغام و به صورت یک ردیف ذخیره می‌شود', async () => {
    jest.useFakeTimers();
    const first = { id: 25, type: 'product', documentId: 'doc-25', quantity: 2 };
    const second = { id: 'doc-25', type: 'product', externalId: 'doc-25', quantity: 3 };
    fetchProfileCartData.mockResolvedValue({ cartData: { state: { items: [first, second] } } });
    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 25, documentId: 'doc-25', quantity: 5 });
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(updateProfileCartData).toHaveBeenCalledWith(expect.objectContaining({
        state: expect.objectContaining({ items }),
    }), 7);
    unmount();
});

test('حذف ذخیره‌نشده پس از بارگذاری مجدد با سبد قدیمی سرور جایگزین نمی‌شود', async () => {
    jest.useFakeTimers();
    useCartStore.setState({ items: [], pendingCartSync: true, cartSyncRevision: 3 });
    fetchProfileCartData.mockResolvedValue({ cartData: { state: { items: [course] } } });
    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual([]);
    expect(useCartStore.getState().pendingCartSync).toBe(true);
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(updateProfileCartData).toHaveBeenCalledWith(expect.objectContaining({ revision: null, state: expect.objectContaining({ items: [] }) }), 7);
    expect(useCartStore.getState().pendingCartSync).toBe(false);
    unmount();
});

test('پاسخ ذخیرهٔ قبلی تغییر تازهٔ سبد را ذخیره‌شده اعلام نمی‌کند', async () => {
    jest.useFakeTimers();
    let finish;
    fetchProfileCartData.mockResolvedValue({ cartData: null });
    updateProfileCartData.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    useCartStore.setState({ items: [course], pendingCartSync: true, cartSyncRevision: 1 });
    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(2000); });
    act(() => useCartStore.getState().removeItem(8, 'course'));
    await act(async () => finish({}));
    expect(useCartStore.getState().pendingCartSync).toBe(true);
    expect(useCartStore.getState().items).toEqual([]);
    unmount();
});

test('شکست بازیابی نیز اجازهٔ نوشتن سبد خالی نمی‌دهد و با اتصال دوباره بازیابی می‌شود', async () => {
    jest.useFakeTimers();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    fetchProfileCartData.mockRejectedValueOnce(new Error('قطع ارتباط'))
        .mockResolvedValueOnce({ cartData: { state: { items: [course] } } });
    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(5000); });
    expect(updateProfileCartData).not.toHaveBeenCalled();
    await act(async () => { window.dispatchEvent(new Event('online')); });
    expect(useCartStore.getState().items).toEqual([course]);
    expect(useCartStore.getState().hydratedUserId).toBe(7);
    unmount();
    log.mockRestore();
});

test('پاسخ کند پروفایل باعث ذخیره سبد خالی نمی‌شود', async () => {
    jest.useFakeTimers();
    let resolve;
    fetchProfileCartData.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { unmount } = renderHook(() => useCartSync());
    await act(async () => { jest.advanceTimersByTime(5000); });
    expect(updateProfileCartData).not.toHaveBeenCalled();
    await act(async () => { resolve({ cartData: { state: { items: [course] } } }); });
    expect(useCartStore.getState().items).toEqual([course]);
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(updateProfileCartData).toHaveBeenCalledWith(expect.objectContaining({ state: expect.objectContaining({ items: [course] }) }), 7);
    unmount();
});

test('پاسخ دیرهنگام اقلامی را که کاربر اضافه کرده بازنویسی نمی‌کند', async () => {
    let resolve;
    fetchProfileCartData.mockReturnValue(new Promise((r) => { resolve = r; }));
    const { unmount } = renderHook(() => useCartSync());
    act(() => useCartStore.setState({ items: [otherChapter] }));
    await act(async () => resolve({ cartData: { state: { items: [course] } } }));
    expect(useCartStore.getState().items).toEqual([otherChapter]);
    unmount();
});

test('خرید فصل، دوره و فصل دیگر را از سبد حذف نمی‌کند', async () => {
    fetchProfileCartData.mockResolvedValue({ cartData: null });
    useCartStore.setState({ items: [course, chapter, otherChapter] });
    useOrdersStore.setState({ userId: '7', hasFetched: true, orders: [{ paymentStatus: 'paid', items: [{ __component: 'order.course-order-item', courseId: 8, chapterId: 2 }] }] });
    const { unmount } = renderHook(() => useCartSync());
    await waitFor(() => expect(useCartStore.getState().hydratedUserId).toBe(7));
    expect(useCartStore.getState().items).toEqual([course, otherChapter]);
    unmount();
});

test.each(['pending_payment', 'paid'])('پاک‌سازی نتیجه وابسته به تأیید سرور است: %s', async (paymentStatus) => {
    useCartStore.setState({ items: [course, otherChapter], hydratedUserId: 7 });
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ paymentStatus, items: [{ courseId: 8 }] }] }) });
    const { unmount } = renderHook(() => useCompletedOrderCart('success', 'order-one'));
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual(paymentStatus === 'paid' ? [otherChapter] : [course, otherChapter]);
    unmount();
});

test('نتیجهٔ بدون شناسه سفارش سبد را پاک نمی‌کند', () => {
    useCartStore.setState({ items: [course], hydratedUserId: 7 });
    global.fetch = jest.fn();
    const { unmount } = renderHook(() => useCompletedOrderCart('success', null));
    expect(global.fetch).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toEqual([course]);
    unmount();
});

test('بازکردن دوبارهٔ رسید موفق محصول تازه‌افزوده‌شده را حذف نمی‌کند', async () => {
    const product = { id: 5, type: 'product', quantity: 1 };
    useCartStore.setState({ items: [product, course], hydratedUserId: 7 });
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ paymentStatus: 'paid', items: [{ productId: 5, quantity: 1 }] }] }) });
    const first = renderHook(() => useCompletedOrderCart('success', 'paid-one'));
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual([course]);
    first.unmount();
    act(() => useCartStore.setState({ items: [course, product] }));
    const second = renderHook(() => useCompletedOrderCart('success', 'paid-one'));
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual([course, product]);
    expect(fetch).toHaveBeenCalledTimes(1);
    second.unmount();
});

test.each(['cancel', 'failed'])('نتیجهٔ %s هیچ قلمی را پاک نمی‌کند', async (status) => {
    useCartStore.setState({ items: [course, chapter], hydratedUserId: 7 });
    global.fetch = jest.fn();
    const { unmount } = renderHook(() => useCompletedOrderCart(status, 'unpaid-one'));
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual([course, chapter]);
    expect(fetch).not.toHaveBeenCalled();
    unmount();
});

test('اختلال استعلام سفارش باعث حذف سبد یا علامت‌گذاری نتیجه نمی‌شود', async () => {
    useCartStore.setState({ items: [course], hydratedUserId: 7 });
    global.fetch = jest.fn().mockRejectedValue(new Error('قطع ارتباط'));
    const { unmount } = renderHook(() => useCompletedOrderCart('success', 'unknown-one'));
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual([course]);
    expect(useCartStore.getState().processedOrders).toEqual({});
    unmount();
});

test('revision جدیدتر سرور هنگام بازکردن مجدد مرورگر سبد قدیمی localStorage را جایگزین و بازنویسی نمی‌کند', async () => {
    jest.useFakeTimers();
    const staleItem = { id: 'p1', documentId: 'p1', type: 'product', quantity: 2, price: 100 };
    const serverItem = { id: 'p-new', documentId: 'p-new', type: 'product', quantity: 1, price: 80 };
    useCartStore.setState({ items: [staleItem], cartRevision: 1, pendingCartSync: false, cartSyncRevision: 0 });
    fetchProfileCartData.mockResolvedValue({
        cartData: { state: { items: [serverItem] }, version: 3, revision: 2 },
    });

    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual([serverItem]);
    expect(useCartStore.getState().cartRevision).toBe(2);
    expect(useCartStore.getState().pendingCartSync).toBe(false);

    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(updateProfileCartData).not.toHaveBeenCalled();
    unmount();
});

test('پاک‌سازی سرور (null) پس از خرید سبد قدیمی localStorage را پاک می‌کند و آن را بازنویسی نمی‌کند', async () => {
    jest.useFakeTimers();
    const staleItem = { id: 'p1', documentId: 'p1', type: 'product', quantity: 1, price: 100 };
    useCartStore.setState({ items: [staleItem], cartRevision: 3, pendingCartSync: false, cartSyncRevision: 0 });
    fetchProfileCartData.mockResolvedValue({ cartData: null });

    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual([]);
    expect(useCartStore.getState().cartRevision).toBeNull();

    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(updateProfileCartData).not.toHaveBeenCalled();
    unmount();
});

test('در رویدادهای focus و online نسخهٔ جدیدتر سرور دریافت و جایگزین می‌شود', async () => {
    jest.useFakeTimers();
    const initialItem = { id: 'p1', documentId: 'p1', type: 'product', quantity: 2, price: 100 };
    const updatedItem = { id: 'p1', documentId: 'p1', type: 'product', quantity: 1, price: 100 };
    useCartStore.setState({ items: [initialItem], cartRevision: 4, pendingCartSync: false, cartSyncRevision: 0 });
    fetchProfileCartData
        .mockResolvedValueOnce({ cartData: { state: { items: [initialItem] }, revision: 4 } })
        .mockResolvedValueOnce({ cartData: { state: { items: [updatedItem] }, revision: 5 } });

    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    expect(useCartStore.getState().items).toEqual([initialItem]);

    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(useCartStore.getState().items).toEqual([updatedItem]);
    expect(useCartStore.getState().cartRevision).toBe(5);

    await act(async () => { jest.advanceTimersByTime(3000); });
    expect(updateProfileCartData).not.toHaveBeenCalled();
    unmount();
});

test('ذخیرهٔ واقعی سبد فیلد revision را ارسال و با پاسخ سرور هم‌تراز می‌کند', async () => {
    jest.useFakeTimers();
    const item = { id: 'p1', documentId: 'p1', type: 'product', quantity: 1, price: 100 };
    useCartStore.setState({ items: [item], cartRevision: 2, pendingCartSync: true, cartSyncRevision: 1 });
    fetchProfileCartData.mockResolvedValue({ cartData: { state: { items: [item] }, revision: 2 } });
    updateProfileCartData.mockResolvedValueOnce({
        ok: true,
        id: 7,
        cartData: { state: { items: [item] }, revision: 3 },
    });

    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(2000); });

    expect(updateProfileCartData).toHaveBeenCalledWith(expect.objectContaining({
        revision: 2,
        state: expect.objectContaining({ items: [item] }),
    }), 7);
    expect(useCartStore.getState().cartRevision).toBe(3);
    expect(useCartStore.getState().pendingCartSync).toBe(false);
    unmount();
});

test('409 with newer cart rebases only local addition and sends the newer revision', async () => {
    jest.useFakeTimers();
    const a = { id: 'a', type: 'product', quantity: 1 };
    const b = { id: 'b', type: 'product', quantity: 1 };
    fetchProfileCartData.mockResolvedValue({ cartData: { revision: 1, state: { items: [] } } });
    updateProfileCartData.mockResolvedValueOnce({ conflict: true, cartData: { revision: 2, state: { items: [b] } } })
        .mockImplementationOnce(async payload => ({ cartData: { ...payload, revision: 3 } }));
    const { unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    act(() => useCartStore.getState().addItem(a));
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(useCartStore.getState().items.map(item => item.id)).toEqual(['b', 'a']);
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(updateProfileCartData).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 2,
        state: expect.objectContaining({ items: [b, expect.objectContaining({ id: 'a' })] }) }), 7);
    unmount();
});

test.each(['logout', 'switch'])('old save cannot change or replay after %s and login to the same account', async transition => {
    jest.useFakeTimers();
    const old = { id: 'old', type: 'product', quantity: 1 };
    const fresh = { id: 'fresh', type: 'product', quantity: 1 };
    let resolveOld;
    fetchProfileCartData.mockResolvedValue({ id: 7, cartData: { revision: 1, state: { items: [] } } });
    updateProfileCartData.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    const { rerender, unmount } = renderHook(() => useCartSync());
    await act(async () => {});
    act(() => useCartStore.getState().addItem(old));
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(updateProfileCartData).toHaveBeenCalledTimes(1);
    const oldAttempt = useCartStore.getState().cartWriteInFlight;
    expect(oldAttempt).not.toBeNull();
    const otherUser = transition === 'logout' ? null : 8;
    if (otherUser) fetchProfileCartData.mockResolvedValue({ id: 8, cartData: { revision: 4, state: { items: [] } } });
    await act(async () => {
        useCartStore.getState().setCartUser(otherUser);
        mockSession = otherUser ? { status: 'authenticated', data: { user: { id: otherUser } } } : { status: 'unauthenticated', data: null };
        rerender();
    });
    expect(useCartStore.getState().cartWriteInFlight).toBeNull();
    fetchProfileCartData.mockResolvedValue({ id: 7, cartData: { revision: 5, state: { items: [fresh] } } });
    await act(async () => {
        useCartStore.getState().setCartUser(7);
        mockSession = { status: 'authenticated', data: { user: { id: 7 } } };
        rerender();
    });
    expect(useCartStore.getState().items).toEqual([fresh]);
    expect(useCartStore.getState().cartRevision).toBe(5);
    // A delayed successful response with the same user ID must still be ignored.
    await act(async () => resolveOld({ cartData: { revision: 2, state: { items: [old] } } }));
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(useCartStore.getState().items).toEqual([fresh]);
    expect(useCartStore.getState().cartRevision).toBe(5);
    expect(updateProfileCartData).toHaveBeenCalledTimes(1);
    expect(useCartStore.getState().cartWriteInFlight).toBeNull();
    unmount();
});

test('retry in unchanged login reuses the exact persisted mutation after network failure', async () => {
    jest.useFakeTimers();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    fetchProfileCartData.mockResolvedValue({ id: 7, cartData: { revision: 1, state: { items: [] } } });
    updateProfileCartData.mockRejectedValueOnce(new Error('offline'))
        .mockImplementationOnce(async payload => ({ cartData: { ...payload, revision: 2 } }));
    const { unmount } = renderHook(() => useCartSync());
    try {
        await act(async () => {});
        act(() => useCartStore.getState().addItem({ id: 'retry', type: 'product', quantity: 1 }));
        await act(async () => { jest.advanceTimersByTime(2000); });
        const first = updateProfileCartData.mock.calls[0][0];
        expect(useCartStore.getState().cartWriteInFlight.payload).toEqual(first);
        await act(async () => { window.dispatchEvent(new Event('online')); });
        await act(async () => { jest.advanceTimersByTime(2000); });
        expect(updateProfileCartData).toHaveBeenCalledTimes(2);
        expect(updateProfileCartData.mock.calls[1][0]).toEqual(first);
        expect(useCartStore.getState().cartWriteInFlight).toBeNull();
        expect(useCartStore.getState().cartRevision).toBe(2);
    } finally { log.mockRestore(); unmount(); }
});
