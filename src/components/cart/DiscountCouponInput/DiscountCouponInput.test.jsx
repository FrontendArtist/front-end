import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import DiscountCouponInput from './DiscountCouponInput';
import CartSyncProvider from '@/components/providers/CartSyncProvider';
import { useCartStore, selectFinalTotalPrice } from '@/store/useCartStore';
import { GUEST_CART_KEY } from '@/lib/cartSyncMerge';
jest.mock('next-auth/react', () => ({ useSession: () => ({ data: null, status: 'unauthenticated' }) }));
jest.mock('@/hooks/useAccountOrders', () => ({ useAccountOrderItems: () => [] }));
jest.mock('@/lib/client/profileClientApi', () => ({ fetchProfileCartData: jest.fn(), updateProfileCartData: jest.fn() }));

beforeEach(() => {
    const items = [{ id: 1, type: 'product', price: 101, priceNoor: 101, quantity: 1 }];
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
    useCartStore.setState({ items, userId: null, hydratedUserId: null, appliedCoupon: null, couponError: '',
        pendingCartSync: false, pendingBaseItems: null, needsServerRebase: false,
        pendingPurchaseLines: [], cartWriteInFlight: null, deferredServerCart: null });
});

afterEach(async () => { await act(async () => {}); });

test('فرم وارد کردن کد تخفیف از ابتدا باز است', () => {
    render(<DiscountCouponInput />);
    expect(screen.getByPlaceholderText('کد تخفیف دارید؟ وارد کنید...')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'اعمال کد' })).toBeTruthy();
    expect(screen.queryByText('کد تخفیف دارید؟ ثبت کد')).toBeNull();
});

test('رابط پس از تغییر سبد مبلغ قدیمی را پنهان و کد را خودکار دوباره بررسی می‌کند', async () => {
    let finish;
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({
        valid: true, code: 'SALE', discountAmount: 10, originalTotalPrice: 101, finalTotalPrice: 91,
    }) }).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    render(<><CartSyncProvider /><DiscountCouponInput /></>);
    fireEvent.change(screen.getByPlaceholderText('کد تخفیف دارید؟ وارد کنید...'), { target: { value: 'SALE' } });
    fireEvent.click(screen.getByText('اعمال کد'));
    await waitFor(() => expect(selectFinalTotalPrice(useCartStore.getState())).toBe(91));
    act(() => useCartStore.getState().updateQuantity(1, 2));
    expect(screen.getByText('در حال بررسی کد برای سبد فعلی…')).toBeTruthy();
    expect(selectFinalTotalPrice(useCartStore.getState())).toBe(202);
    await act(async () => finish({ ok: true, json: async () => ({ valid: true, code: 'SALE', discountAmount: 15,
        originalTotalPrice: 202, finalTotalPrice: 187 }) }));
    expect(selectFinalTotalPrice(useCartStore.getState())).toBe(187);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('در حال بررسی کد برای سبد فعلی…')).toBeNull();
});

test('حذف کد در زمان بررسی، پاسخ دیرهنگام را در رابط بی‌اثر می‌کند', async () => {
    let finish;
    global.fetch = jest.fn(() => new Promise(resolve => { finish = resolve; }));
    render(<><CartSyncProvider /><DiscountCouponInput /></>);
    fireEvent.change(screen.getByPlaceholderText('کد تخفیف دارید؟ وارد کنید...'), { target: { value: 'SALE' } });
    fireEvent.click(screen.getByText('اعمال کد'));
    fireEvent.click(screen.getByLabelText('حذف کد تخفیف'));
    await act(async () => finish({ ok: true, json: async () => ({ valid: true, code: 'SALE', discountAmount: 101,
        originalTotalPrice: 101, finalTotalPrice: 0 }) }));
    expect(screen.getByText('اعمال کد')).toBeTruthy();
    expect(useCartStore.getState().appliedCoupon).toBeNull();
    expect(selectFinalTotalPrice(useCartStore.getState())).toBe(101);
});

test('ادغام تغییر واقعی تب دیگر، پاسخ کوپن سبد قبلی را نامعتبر می‌کند', async () => {
    let finishOld;
    let finishMerged;
    global.fetch = jest.fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({
            valid: true, code: 'SALE', discountAmount: 10, originalTotalPrice: 101, finalTotalPrice: 91,
        }) })
        .mockReturnValueOnce(new Promise(resolve => { finishOld = resolve; }))
        .mockReturnValueOnce(new Promise(resolve => { finishMerged = resolve; }));

    render(<><CartSyncProvider /><DiscountCouponInput /></>);
    fireEvent.change(screen.getByPlaceholderText('کد تخفیف دارید؟ وارد کنید...'), { target: { value: 'SALE' } });
    fireEvent.click(screen.getByText('اعمال کد'));
    await waitFor(() => expect(selectFinalTotalPrice(useCartStore.getState())).toBe(91));

    const otherTabItem = { id: 2, type: 'product', price: 50, priceNoor: 50, quantity: 1 };
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify([...useCartStore.getState().items, otherTabItem]));
    await act(async () => useCartStore.getState().updateQuantity(1, 2));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    expect(selectFinalTotalPrice(useCartStore.getState())).toBe(252);

    await act(async () => finishOld({ ok: true, json: async () => ({
        valid: true, code: 'SALE', discountAmount: 15, originalTotalPrice: 202, finalTotalPrice: 187,
    }) }));
    expect(selectFinalTotalPrice(useCartStore.getState())).toBe(252);

    await act(async () => finishMerged({ ok: true, json: async () => ({
        valid: true, code: 'SALE', discountAmount: 20, originalTotalPrice: 252, finalTotalPrice: 232,
    }) }));
    expect(selectFinalTotalPrice(useCartStore.getState())).toBe(232);
    expect(fetch).toHaveBeenCalledTimes(3);
});
