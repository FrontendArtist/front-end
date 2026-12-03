import { useCartStore } from './useCartStore';
import { cancelOrdersAfterRemoval } from '@/lib/client/cartRemovalApi';
import { cancelActiveCourseCart, hasActiveCourseCart } from '@/lib/courseCartApi';
import { getSession } from 'next-auth/react';
jest.mock('@/lib/client/cartRemovalApi', () => ({ cancelOrdersAfterRemoval: jest.fn() }));
jest.mock('@/lib/courseCartApi', () => ({
    cancelActiveCourseCart: jest.fn(),
    hasActiveCourseCart: jest.fn(() => false),
}));
jest.mock('next-auth/react', () => ({ getSession: jest.fn() }));
const course = { id: 42, type: 'course' };
const other = { id: 43, type: 'course' };
beforeEach(() => {
    jest.clearAllMocks();
    cancelOrdersAfterRemoval.mockResolvedValue(undefined);
    useCartStore.setState({ items: [course, other], userId: 7, removalError: null });
});

test('حذف دستی همان قلم حذف‌شده و اقلام باقی‌مانده را به سرور می‌فرستد', async () => {
    await useCartStore.getState().removeItemManually(42, 'course');
    expect(useCartStore.getState().items).toEqual([other]);
    expect(cancelOrdersAfterRemoval).toHaveBeenCalledWith(course, [other]);
    await useCartStore.getState().removeItemManually(43, 'course');
    expect(cancelOrdersAfterRemoval).toHaveBeenLastCalledWith(other, []);
    const persisted = JSON.parse(localStorage.getItem('cart-storage')).state;
    expect(persisted.items).toEqual([]);
    expect(persisted.pendingCartSync).toBe(true);
});
test('پاک‌سازی خودکار و خروج از حساب درخواست لغو نمی‌فرستند', () => {
    useCartStore.getState().removeItem(42, 'course');
    useCartStore.getState().clearCart();
    expect(cancelOrdersAfterRemoval).not.toHaveBeenCalled();
});
test('سبد مهمان بدون درخواست لغو تغییر می‌کند', async () => {
    useCartStore.setState({ userId: null });
    await useCartStore.getState().removeItemManually(42, 'course');
    expect(useCartStore.getState().items).toEqual([other]);
    expect(cancelOrdersAfterRemoval).not.toHaveBeenCalled();
});
test('شکست درخواست قلم را برمی‌گرداند و خطای قابل نمایش ثبت می‌کند', async () => {
    cancelOrdersAfterRemoval.mockRejectedValue(new Error('خطای ارتباط'));
    await useCartStore.getState().removeItemManually(42, 'course');
    expect(useCartStore.getState().items).toContainEqual(course);
    expect(useCartStore.getState().removalError).toBe('خطای ارتباط');
});
test('کاهش تعداد تا صفر نیز حذف دستی محسوب می‌شود', async () => {
    const product = { id: 4, type: 'product', quantity: 1 };
    useCartStore.setState({ items: [product] });
    useCartStore.getState().updateQuantity(4, 0);
    await Promise.resolve();
    expect(cancelOrdersAfterRemoval).toHaveBeenCalledWith(product, []);
});

test('اقدامات صریح کاربر سبد فعال بای‌مانی را لغو می‌کنند و خطای لغو مانع UI نمی‌شود', async () => {
    hasActiveCourseCart.mockReturnValue(true);
    getSession.mockResolvedValue({ user: { jwt: 'jwt-user-7' } });
    cancelActiveCourseCart.mockRejectedValue(new Error('503 unavailable'));

    const product = { id: 9, type: 'product', quantity: 2 };
    useCartStore.setState({ items: [product, course], userId: 7 });

    useCartStore.getState().updateQuantity(9, 3, 'product');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(useCartStore.getState().items.find(x => x.id === 9)?.quantity).toBe(3);
    expect(cancelActiveCourseCart).toHaveBeenCalledWith(7, 'jwt-user-7');

    await useCartStore.getState().removeItemManually(42, 'course');
    expect(useCartStore.getState().items.some(x => x.id === 42)).toBe(false);

    useCartStore.getState().clearCartManually();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(useCartStore.getState().items).toEqual([]);
});

test('پاک‌سازی‌های خودکار و خروج هرگز cancel بای‌مانی صدا نمی‌زنند', async () => {
    hasActiveCourseCart.mockReturnValue(true);
    getSession.mockResolvedValue({ user: { jwt: 'jwt-user-7' } });
    useCartStore.setState({ items: [course, other], userId: 7 });

    useCartStore.getState().removeItem(42, 'course');
    useCartStore.getState().removePaidCoursesAndChapters({ courseIds: [43] });
    useCartStore.getState().setCartUser(8);
    useCartStore.getState().clearCart();
    useCartStore.setState({ items: [course], userId: 7, hydratedUserId: 7 });
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(cancelActiveCourseCart).not.toHaveBeenCalled();
});

test('addItem فقط وقتی اقلام یا تعداد عوض می‌شود لغو بهترین‌تلاش می‌فرستد', async () => {
    hasActiveCourseCart.mockReturnValue(true);
    getSession.mockResolvedValue({ user: { jwt: 'jwt-user-7' } });
    useCartStore.setState({ items: [course], userId: 7 });

    useCartStore.getState().addItem({ id: 42, type: 'course', priceNoor: 10 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(cancelActiveCourseCart).not.toHaveBeenCalled();

    useCartStore.getState().addItem({ id: 50, type: 'course', documentId: 'course-new', priceNoor: 12 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(useCartStore.getState().items.some(item => item.id === 50)).toBe(true);
    expect(cancelActiveCourseCart).toHaveBeenCalledWith(7, 'jwt-user-7');

    cancelActiveCourseCart.mockClear();
    useCartStore.getState().addItem({ id: 9, type: 'product', priceNoor: 5 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(useCartStore.getState().items.find(item => item.id === 9)?.quantity).toBe(1);
    expect(cancelActiveCourseCart).toHaveBeenCalledWith(7, 'jwt-user-7');

    cancelActiveCourseCart.mockClear();
    useCartStore.getState().addItem({ id: 9, type: 'product', priceNoor: 5 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(useCartStore.getState().items.find(item => item.id === 9)?.quantity).toBe(2);
    expect(cancelActiveCourseCart).toHaveBeenCalledWith(7, 'jwt-user-7');
});
