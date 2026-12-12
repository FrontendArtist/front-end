import { render, screen, fireEvent } from '@testing-library/react';
import CartPage from '../page';
import { useCartStore } from '@/store/useCartStore';
import useAuthStore from '@/store/authStore';
import { useSession } from 'next-auth/react';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('next-auth/react', () => ({ useSession: jest.fn() }));
jest.mock('@/lib/courseCartPreviewApi', () => ({
    ...jest.requireActual('@/lib/courseCartPreviewApi'),
    previewCourseCart: jest.fn(),
}));
jest.mock('@/lib/courseCartApi', () => ({
    prepareCourseCart: jest.fn(),
    getCourseCartId: jest.fn(() => 'cart-1'),
    getExistingCourseCartId: jest.fn(),
    getCourseCart: jest.fn(),
    getActiveCourseCart: jest.fn(),
}));
jest.mock('@/lib/byeMoneyApi', () => ({
    getWalletBalanceWithByeMoney: jest.fn(),
}));
jest.mock('@/components/cart/DiscountCouponInput/DiscountCouponInput', () => () => null);
jest.mock('@/components/ui/PriceWithHint/PriceWithHint', () => ({ price }) => <span>{price} نور</span>);
jest.mock('@/components/ui/BreadCrumb/Breadcrumb', () => () => null);
jest.mock('next/image', () => () => null);

describe('سناریوهای وضعیت نشست کاربر در سبد خرید', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        useCartStore.setState({
            items: [
                { id: 42, documentId: 'course-1', type: 'course', title: 'دوره اول', price: 150, quantity: 1, slug: 'c1' },
                { id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 1, slug: 'p1' },
            ],
            appliedCoupon: null,
        });
    });

    test('کاربر مهمان: پیام راهنما و دکمه ورود نمایش داده می‌شود و کلیک فقط مودال ورود را باز می‌کند', () => {
        useSession.mockReturnValue({ data: null, status: 'unauthenticated' });
        const openAuthModal = jest.fn();
        useAuthStore.setState({ openAuthModal });

        render(<CartPage />);

        expect(screen.getByText(/برای محاسبه قیمت نهایی، هزینه ارسال و بررسی موجودی کیف نور وارد حساب کاربری شوید/)).toBeTruthy();
        expect(screen.queryByText('در انتظار بررسی قیمت')).toBeNull();
        expect(screen.queryByText(/فیلترشکن \(VPN\)/)).toBeNull();

        const loginBtn = screen.getByRole('button', { name: 'ورود به حساب و ادامه خرید' });
        expect(loginBtn.disabled).toBe(false);
        fireEvent.click(loginBtn);

        expect(openAuthModal).toHaveBeenCalledTimes(1);
        expect(openAuthModal).toHaveBeenCalledWith();
    });

    test('در حالت بارگذاری نشست، دکمه غیرفعال با متن «در حال بررسی...» نمایش داده می‌شود', () => {
        useSession.mockReturnValue({ data: null, status: 'loading' });

        render(<CartPage />);

        const loadingBtn = screen.getByRole('button', { name: 'در حال بررسی...' });
        expect(loadingBtn.disabled).toBe(true);
    });
});
