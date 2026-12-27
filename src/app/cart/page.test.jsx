import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';
import { StrictMode } from 'react';
import CartPage from './page';
import { useCartStore } from '@/store/useCartStore';
import { prepareCourseCart, getCourseCart, getExistingCourseCartId, getActiveCourseCart, adoptActiveCourseCart, getCourseCartId, getStoredCourseCartReservationId } from '@/lib/courseCartApi';
import { previewCourseCart } from '@/lib/courseCartPreviewApi';
import { getWalletBalanceWithByeMoney } from '@/lib/byeMoneyApi';
import { executeNoorCartPurchase } from '@/lib/checkoutService';
import { buildReviewNoticeText } from '@/lib/reviewNotice';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 7, jwt: 'jwt' } }, status: 'authenticated' }) }));
jest.mock('@/lib/courseCartApi', () => ({ prepareCourseCart: jest.fn(), getCourseCartId: jest.fn(() => 'cart-1'), getExistingCourseCartId: jest.fn(), getCourseCart: jest.fn(), getActiveCourseCart: jest.fn(), adoptActiveCourseCart: jest.fn(), getStoredCourseCartReservationId: jest.fn(() => null) }));
jest.mock('@/lib/courseCartPreviewApi', () => ({ ...jest.requireActual('@/lib/courseCartPreviewApi'), previewCourseCart: jest.fn() }));
jest.mock('@/lib/byeMoneyApi', () => ({ getWalletBalanceWithByeMoney: jest.fn() }));
jest.mock('@/lib/checkoutService', () => ({ executeNoorCartPurchase: jest.fn() }));
jest.mock('@/components/cart/DiscountCouponInput/DiscountCouponInput', () => () => null);
jest.mock('@/components/ui/PriceWithHint/PriceWithHint', () => ({ price, hideHint }) => (
    <span data-testid="price-hint" data-hide-hint={hideHint ? 'true' : 'false'}>{price} نور</span>
));
jest.mock('@/components/ui/BreadCrumb/Breadcrumb', () => () => null);
jest.mock('next/image', () => () => null);

const course = (id = 'course-1', price = 150) => ({ externalCourseId: id, title: 'عنوان معتبر', basePriceInNoor: price, itemDiscountInNoor: 0, couponDiscountInNoor: 0, priceInNoor: price });
const byeMoneyCourse = (id = 'course-1', price = 150) => ({ externalItemId: id, title: 'عنوان معتبر', priceInNoor: price, purchaseStatus: 'NotPurchased' });
const quote = (price = 150) => ({ couponCode: null, originalTotalInNoor: price, itemDiscountInNoor: 0, couponDiscountInNoor: 0, priceInNoor: price, courses: [course('course-1', price)] });
const ready = (price = 150, shortfall = 0, courses = [byeMoneyCourse('course-1', price)]) => ({
    cartId: 'cart-1', status: 'Ready', couponCode: null,
    originalTotalInNoor: price, itemDiscountInNoor: 0, couponDiscountInNoor: 0, priceInNoor: price,
    balanceInNoor: price - shortfall, shortfallInNoor: shortfall,
    courses,
});
const purchaseButton = () => screen.findByRole('button', { name: 'خرید با کیف نور' });
const validAddress = (overrides = {}) => ({
    addressVersion: 'ver-default',
    recipientName: 'علی',
    recipientPhone: '09120000000',
    province: 'تهران',
    city: 'تهران',
    fullAddress: 'تهران، خیابان آزادی، پلاک ۱',
    cityLink: { documentId: 'city-1', name: 'تهران', province: { name: 'تهران' } },
    ...overrides,
});
const originalGlobalFetch = global.fetch;
beforeEach(() => {
    jest.resetAllMocks();
    global.fetch = jest.fn(async (url) => String(url).includes('/api/profile')
        ? { ok: true, json: async () => ({ address: validAddress() }) }
        : { ok: false, json: async () => ({}) });
    getCourseCartId.mockImplementation(() => 'cart-1');
    useCartStore.setState({ items: [{ id: 42, documentId: 'course-1', type: 'course', title: 'دوره', price: 999, quantity: 1, slug: 'course' }], appliedCoupon: null, userId: 7, hydratedUserId: 7 });
    previewCourseCart.mockResolvedValue(quote());
    prepareCourseCart.mockResolvedValue(ready());
    getWalletBalanceWithByeMoney.mockResolvedValue({ success: true, balance: 1000 });
});
afterEach(() => { global.fetch = originalGlobalFetch; });

test('خطای کوپن حالت انتظار را پایان می‌دهد و قیمت بدون کوپن بازیابی می‌شود', async () => {
    useCartStore.setState({ appliedCoupon: { code: 'INVALID', awaitingQuote: true } });
    previewCourseCart.mockRejectedValueOnce(new Error('کد تخفیف نامعتبر است.')).mockResolvedValue(quote());
    render(<CartPage />);
    await purchaseButton();
    expect(useCartStore.getState().appliedCoupon).toBeNull();
    expect(useCartStore.getState().couponError).toBe('کد تخفیف نامعتبر است.');
    expect(prepareCourseCart).not.toHaveBeenCalled();
});

test('نمایش، فوکوس و نمایش مجدد صفحه هیچ آماده‌سازی مالی یا رزروی ایجاد نمی‌کنند', async () => {
    render(<StrictMode><CartPage /></StrictMode>);
    await purchaseButton();
    const previewCount = previewCourseCart.mock.calls.length;
    await act(async () => {
        window.dispatchEvent(new Event('focus'));
        window.dispatchEvent(new Event('pageshow'));
    });
    await waitFor(() => expect(previewCourseCart).toHaveBeenCalledTimes(previewCount + 1));
    expect(prepareCourseCart).not.toHaveBeenCalled();
    expect(getCourseCart).not.toHaveBeenCalled();
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
    expect(screen.queryByText('999 نور')).toBeNull();
});

test.each([[150, 0, 'خرید با کیف نور'], [20, 130, 'پرداخت آنلاین و خرید']])('آماده‌سازی فقط پس از کلیک و پرداخت با کسری نهایی سرور انجام می‌شود: %s', async (balance, shortfall, label) => {
    getWalletBalanceWithByeMoney.mockResolvedValue({ success: true, balance });
    prepareCourseCart.mockResolvedValue(ready(150, shortfall));
    render(<CartPage />);
    const button = await screen.findByRole('button', { name: label });
    expect(prepareCourseCart).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledWith(expect.objectContaining({ cartId: 'cart-1', jwt: 'jwt', payOnline: shortfall > 0 })));
    expect(prepareCourseCart).toHaveBeenCalledTimes(1);
});

test('عدم دسترسی به موجودی مانع نمایش قیمت مستقل استرپی نیست', async () => {
    getWalletBalanceWithByeMoney.mockResolvedValue({ success: false });
    render(<CartPage />);
    expect(await screen.findByRole('button', { name: 'ادامه پرداخت' })).toBeTruthy();
    expect(screen.getAllByText('150 نور').length).toBeGreaterThan(0);
    expect(prepareCourseCart).not.toHaveBeenCalled();
});

test('تغییر قیمت هنگام پرداخت قبل از برداشت نمایش داده می‌شود و تأیید دوباره لازم دارد', async () => {
    prepareCourseCart.mockResolvedValue(ready(200));
    render(<CartPage />);
    fireEvent.click(await purchaseButton());
    await screen.findByText(/قیمت، تخفیف یا هزینه ارسال تغییر کرده است/);
    expect(screen.getAllByText('200 نور').length).toBeGreaterThan(0);
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledTimes(1));
});

test('دو کلیک هم‌زمان فقط یک آماده‌سازی و خرید دارند', async () => {
    let finish;
    prepareCourseCart.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    render(<CartPage />);
    const button = await purchaseButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(prepareCourseCart).toHaveBeenCalledTimes(1);
    await act(async () => finish(ready()));
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledTimes(1));
});

test('تغییر هزینه ارسال پیش از پرداخت نیازمند تأیید مشتری است و همان نسخه منتقل می‌شود', async () => {
    const reservationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    useCartStore.setState({ items: [{ id: 42, documentId: 'p1', type: 'product', title: 'کالا', price: 999, quantity: 1 }] });
    const physical = {
        couponCode: null, addressVersion: 'ver-default', originalTotalInNoor: 100, itemDiscountInNoor: 0,
        couponDiscountInNoor: 0, shippingAmountInNoor: 20, priceInNoor: 120,
        items: [{ externalId: 'p1', type: 'product', basePriceInNoor: 100, quantity: 1, priceInNoor: 100 }],
    };
    previewCourseCart.mockResolvedValue(physical);
    prepareCourseCart.mockResolvedValue({ ...physical, cartId: 'cart-1', reservationId, status: 'Ready',
        shippingAmountInNoor: 40, priceInNoor: 140, balanceInNoor: 1000, shortfallInNoor: 0 });
    render(<CartPage />);
    fireEvent.click(await purchaseButton());
    expect(screen.queryByText('999 نور')).toBeNull();
    await screen.findByText(/هزینه ارسال تغییر کرده است/);
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
    expect(screen.getAllByText('140 نور').length).toBeGreaterThan(0);
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledWith(expect.objectContaining({
        confirmedQuote: { expectedReservationId: reservationId, expectedTotalInNoor: 140 },
    })));
});

test('تغییر انتخاب هنگام آماده‌سازی، پرداخت انتخاب قبلی را متوقف می‌کند', async () => {
    let finish;
    prepareCourseCart.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    render(<CartPage />);
    fireEvent.click(await purchaseButton());
    await act(async () => useCartStore.setState({ items: [{ id: 99, documentId: 'new', type: 'course' }] }));
    await act(async () => finish(ready()));
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
});

test('اقدام پرداخت تکمیل‌شده قبلی به صفحه نتیجه هدایت می‌شود', async () => {
    getExistingCourseCartId.mockReturnValue('cart-1');
    getCourseCart.mockResolvedValue({ ...ready(), status: 'Paid' });
    render(<CartPage />);
    await screen.findByRole('button', { name: 'خرید با کیف نور' });
    expect(getCourseCart).toHaveBeenCalledWith('cart-1', 'jwt', expect.anything());
    expect(previewCourseCart).not.toHaveBeenCalled();
    expect(prepareCourseCart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'خرید با کیف نور' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/checkout/result?source=noor&cartId=cart-1'));
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
});

test('سبد در انتظار شارژ امکان پرداخت مجدد آنلاین را فراهم می‌کند', async () => {
    getExistingCourseCartId.mockReturnValue('cart-1');
    const awaiting = { ...ready(150, 50), status: 'AwaitingTopUp' };
    getCourseCart.mockResolvedValue(awaiting);
    prepareCourseCart.mockResolvedValue(awaiting);
    render(<CartPage />);
    const retryBtn = await screen.findByRole('button', { name: 'پرداخت مجدد آنلاین' });
    expect(getCourseCart).toHaveBeenCalledWith('cart-1', 'jwt', expect.anything());
    fireEvent.click(retryBtn);
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledWith(expect.objectContaining({
        cartId: 'cart-1',
        payOnline: true,
    })));
});

test('پیام در حال بررسی سبد عدد آستانهٔ غیر ۳۰ را از تنظیم می‌گیرد', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ noCallbackMinutes: 45 }) });
    try {
        getExistingCourseCartId.mockReturnValue('cart-under-review');
        const underReviewCart = { ...ready(150, 50), cartId: 'cart-under-review', status: 'Ready', isUnderReview: true, topUpStatus: 'UnderReview' };
        getCourseCart.mockResolvedValue(underReviewCart);
        prepareCourseCart.mockResolvedValue(underReviewCart);
        render(<CartPage />);
        expect(await screen.findByText(/حدود ۴۵ دقیقه صبر کنید/)).toBeTruthy();
    } finally {
        global.fetch = originalFetch;
    }
});

test('سبد در حالت در حال بررسی دکمه پرداخت مجدد آنلاین را فعال نگه می‌دارد و امکان پرداخت مجدد را فراهم می‌کند', async () => {
    getExistingCourseCartId.mockReturnValue('cart-under-review');
    const underReviewCart = { ...ready(150, 50), cartId: 'cart-under-review', status: 'Ready', isUnderReview: true, topUpStatus: 'UnderReview' };
    getCourseCart.mockResolvedValue(underReviewCart);
    prepareCourseCart.mockResolvedValue(underReviewCart);
    render(<CartPage />);
    const retryBtn = await screen.findByRole('button', { name: 'پرداخت مجدد آنلاین' });
    expect(retryBtn.disabled).toBe(false);
    expect(screen.getByText(buildReviewNoticeText())).toBeTruthy();
    fireEvent.click(retryBtn);
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledWith(expect.objectContaining({
        cartId: 'cart-under-review',
        payOnline: true,
    })));
});

test('رزرو معتبر قبلی بدون استعلام دوباره ظرفیت کوپن بازیابی می‌شود', async () => {
    const items = useCartStore.getState().items;
    useCartStore.setState({ appliedCoupon: { code: 'LAST', pending: true } });
    getExistingCourseCartId.mockReturnValue('cart-1');
    getCourseCart.mockResolvedValue({ ...ready(), couponCode: 'LAST', expiresAtUtc: new Date(Date.now() + 60000).toISOString() });
    render(<CartPage />);
    await purchaseButton();
    expect(previewCourseCart).not.toHaveBeenCalled();
    expect(useCartStore.getState().appliedCoupon).toMatchObject({ code: 'LAST', pending: false, validationItems: items });
});

test('پاسخ دیرهنگام پیش‌نمایش، قیمت انتخاب تازه را بازنویسی نمی‌کند', async () => {
    let finish;
    previewCourseCart.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue(quote(260));
    render(<CartPage />);
    await act(async () => useCartStore.setState({ items: [{ id: 99, documentId: 'new', type: 'course' }] }));
    await purchaseButton();
    await act(async () => finish(quote(999)));
    expect(screen.queryByText('999 نور')).toBeNull();
    expect(screen.getAllByText('260 نور').length).toBeGreaterThan(0);
});

test('کوپن عمومی در خلاصه کم می‌شود و قیمت نمایشی دوره را عوض نمی‌کند', async () => {
    const base = { ...quote(210), courses: [course('one', 105), course('two', 105)] };
    const discounted = { ...base, couponCode: 'ALL10', couponDiscountInNoor: 21, priceInNoor: 189,
        courses: base.courses.map((item, index) => ({ ...item, couponDiscountInNoor: index ? 10 : 11, priceInNoor: index ? 95 : 94 })) };
    useCartStore.setState({ items: [{ id: 1, documentId: 'one', type: 'course' }, { id: 2, documentId: 'two', type: 'course' }] });
    previewCourseCart.mockResolvedValueOnce(base).mockResolvedValue(discounted);
    prepareCourseCart.mockResolvedValue({
        cartId: 'cart-1', status: 'Ready', couponCode: 'ALL10',
        originalTotalInNoor: 210, itemDiscountInNoor: 0, couponDiscountInNoor: 21, priceInNoor: 189,
        balanceInNoor: 200, shortfallInNoor: 0,
        courses: [
            { externalCourseId: 'one', title: 'عنوان معتبر', priceInNoor: 105, purchaseStatus: 'NotPurchased' },
            { externalCourseId: 'two', title: 'عنوان معتبر', priceInNoor: 105, purchaseStatus: 'NotPurchased' },
        ],
    });
    render(<CartPage />);
    await purchaseButton();
    await act(async () => useCartStore.getState().applyCoupon({ code: 'ALL10' }));
    await screen.findByText('189 نور');
    expect(screen.getAllByText('105 نور')).toHaveLength(4);
    expect(screen.queryByText('94 نور')).toBeNull();
    expect(prepareCourseCart).not.toHaveBeenCalled();
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledWith(expect.objectContaining({ payOnline: false })));
    expect(prepareCourseCart).toHaveBeenCalledWith(expect.objectContaining({ externalCourseIds: ['one', 'two'], couponCode: 'ALL10' }), 'jwt');
});

test('ترکیب تخفیف دوره و کوپن: قیمت پایهٔ ردیف‌ها ثابت و هر تخفیف فقط در خلاصه کسر می‌شود', async () => {
    // دوره اول ۱۰۰ با ۲۰ تخفیف دوره، دوره دوم ۲۰۰ بدون تخفیف دوره
    // کوپن ۱۰٪ روی ۲۸۰ نور = ۲۸ نور
    // جمع جزء: ۳۰۰، تخفیف شگفت‌انگیز: ۲۰، تخفیف کوپن: ۲۸، مبلغ قابل پرداخت: ۲۵۲
    const strapiPreview = {
        couponCode: 'SAVE10',
        originalTotalInNoor: 300,
        itemDiscountInNoor: 20,
        couponDiscountInNoor: 28,
        priceInNoor: 252,
        courses: [
            { externalCourseId: 'c1', title: 'دوره اول', basePriceInNoor: 100, itemDiscountInNoor: 20, couponDiscountInNoor: 8, priceInNoor: 72 },
            { externalCourseId: 'c2', title: 'دوره دوم', basePriceInNoor: 200, itemDiscountInNoor: 0, couponDiscountInNoor: 20, priceInNoor: 180 },
        ],
    };
    const byeMoneyReady = {
        cartId: 'cart-combined',
        status: 'Ready',
        couponCode: 'SAVE10',
        originalTotalInNoor: 300,
        itemDiscountInNoor: 20,
        couponDiscountInNoor: 28,
        priceInNoor: 252,
        balanceInNoor: 500,
        shortfallInNoor: 0,
        courses: [
            { externalCourseId: 'c1', title: 'دوره اول', priceInNoor: 100, purchaseStatus: 'NotPurchased' },
            { externalCourseId: 'c2', title: 'دوره دوم', priceInNoor: 200, purchaseStatus: 'NotPurchased' },
        ],
    };
    useCartStore.setState({
        items: [
            { id: 101, documentId: 'c1', type: 'course', title: 'دوره اول' },
            { id: 102, documentId: 'c2', type: 'course', title: 'دوره دوم' },
        ],
        appliedCoupon: { code: 'SAVE10' },
    });
    previewCourseCart.mockResolvedValue(strapiPreview);
    prepareCourseCart.mockResolvedValue(byeMoneyReady);

    render(<CartPage />);
    await purchaseButton();

    // قیمت‌های ردیف‌ها باید قیمت‌های پایه ثابت باشند (۱۰۰ و ۲۰۰)
    expect(screen.getAllByText('100 نور')).toHaveLength(2);
    expect(screen.getAllByText('200 نور')).toHaveLength(2);
    // جمع جزء سبد خرید: ۳۰۰
    expect(screen.getByText('300 نور')).toBeTruthy();
    // تخفیف شگفت‌انگیز: ۲۰
    expect(screen.getByText('20 نور')).toBeTruthy();
    // تخفیف کوپن: ۲۸
    expect(screen.getByText('28 نور')).toBeTruthy();
    // مبلغ قابل پرداخت: ۲۵۲
    expect(screen.getByText('252 نور')).toBeTruthy();

    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledWith(expect.objectContaining({ cartId: 'cart-combined', payOnline: false })));
});

test('تخفیف کامل و خرید رایگان با قالب جدید بای‌مانی', async () => {
    const strapiPreview = {
        couponCode: 'FREE100',
        originalTotalInNoor: 105,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 105,
        priceInNoor: 0,
        courses: [
            { externalCourseId: 'free-c', title: 'دوره رایگان', basePriceInNoor: 105, itemDiscountInNoor: 0, couponDiscountInNoor: 105, priceInNoor: 0 },
        ],
    };
    const byeMoneyReady = {
        cartId: 'cart-free',
        status: 'Ready',
        couponCode: 'FREE100',
        originalTotalInNoor: 105,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 105,
        priceInNoor: 0,
        balanceInNoor: 0,
        shortfallInNoor: 0,
        courses: [
            { externalCourseId: 'free-c', title: 'دوره رایگان', priceInNoor: 105, purchaseStatus: 'NotPurchased' },
        ],
    };
    useCartStore.setState({
        items: [{ id: 201, documentId: 'free-c', type: 'course', title: 'دوره رایگان' }],
        appliedCoupon: { code: 'FREE100' },
    });
    previewCourseCart.mockResolvedValue(strapiPreview);
    prepareCourseCart.mockResolvedValue(byeMoneyReady);

    render(<CartPage />);
    const freeButton = await screen.findByRole('button', { name: 'ثبت‌نام و دسترسی رایگان' });
    fireEvent.click(freeButton);

    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledWith(expect.objectContaining({ cartId: 'cart-free', payOnline: false })));
});

test('پیش‌نمایش استراپی و بازیابی سبد با قالب جدید بای‌مانی بدون هشدار کاذب', async () => {
    getExistingCourseCartId.mockReturnValue('cart-recovered');
    getCourseCart.mockResolvedValue({
        cartId: 'cart-recovered',
        status: 'Ready',
        couponCode: 'ALL10',
        originalTotalInNoor: 210,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 21,
        priceInNoor: 189,
        balanceInNoor: 200,
        shortfallInNoor: 0,
        expiresAtUtc: new Date(Date.now() + 60000).toISOString(),
        courses: [
            { externalCourseId: 'one', title: 'دوره اول', priceInNoor: 105, purchaseStatus: 'NotPurchased' },
            { externalCourseId: 'two', title: 'دوره دوم', priceInNoor: 105, purchaseStatus: 'NotPurchased' },
        ],
    });
    useCartStore.setState({
        items: [
            { id: 1, documentId: 'one', type: 'course', title: 'دوره اول' },
            { id: 2, documentId: 'two', type: 'course', title: 'دوره دوم' },
        ],
        appliedCoupon: { code: 'ALL10' },
    });
    prepareCourseCart.mockResolvedValue({
        cartId: 'cart-recovered',
        status: 'Ready',
        couponCode: 'ALL10',
        originalTotalInNoor: 210,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 21,
        priceInNoor: 189,
        balanceInNoor: 200,
        shortfallInNoor: 0,
        courses: [
            { externalCourseId: 'one', title: 'دوره اول', priceInNoor: 105, purchaseStatus: 'NotPurchased' },
            { externalCourseId: 'two', title: 'دوره دوم', priceInNoor: 105, purchaseStatus: 'NotPurchased' },
        ],
    });

    render(<CartPage />);
    await purchaseButton();

    expect(screen.getAllByText('105 نور')).toHaveLength(4);
    expect(screen.getByText('189 نور')).toBeTruthy();

    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledWith(expect.objectContaining({ cartId: 'cart-recovered' })));
    expect(screen.queryByText(/قیمت، تخفیف یا هزینه ارسال تغییر کرده است/)).toBeNull();
});

test('خطای قیمت فقط پیش‌نمایش را تکرار می‌کند و checkout نمی‌زند', async () => {
    previewCourseCart.mockRejectedValueOnce(new Error('کوپن معتبر نیست.')).mockResolvedValue(quote());
    render(<CartPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'بررسی دوباره' }));
    await purchaseButton();
    expect(prepareCourseCart).not.toHaveBeenCalled();
});

test('رزرو انتخاب قبلی مانع شروع پرداخت انتخاب تازه نمی‌شود و پیش از برداشت مبلغ نیاز به تأیید دارد', async () => {
    previewCourseCart.mockRejectedValue(new Error('ظرفیت کوپن تکمیل است.'));
    render(<CartPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'بررسی و ادامه پرداخت' }));
    await screen.findByText(/مبلغ معتبر سبد دریافت شد/);
    expect(prepareCourseCart).toHaveBeenCalledTimes(1);
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(executeNoorCartPurchase).toHaveBeenCalledTimes(1));
});

test('سبد مختلط شامل دوره و کالای فیزیکی پیش‌نمایش را درست دریافت و نمایش می‌دهد', async () => {
    const mixedPreview = {
        addressVersion: 'ver-default',
        couponCode: null,
        originalTotalInNoor: 250,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 25,
        shippingRuleLabel: 'ارسال ثابت داخلی',
        priceInNoor: 275,
        items: [
            { externalId: 'course-1', externalCourseId: 'course-1', title: 'دوره آموزشی', type: 'course', basePriceInNoor: 150, priceInNoor: 150 },
            { externalId: 'prod-doc-1', externalCourseId: 'prod-doc-1', title: 'کتاب فیزیکی', type: 'product', basePriceInNoor: 100, priceInNoor: 100, quantity: 1 },
        ],
    };
    useCartStore.setState({
        items: [
            { id: 42, documentId: 'course-1', type: 'course', title: 'دوره آموزشی', price: 150, quantity: 1, slug: 'course' },
            { id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' },
        ],
    });
    previewCourseCart.mockResolvedValue(mixedPreview);
    render(<CartPage />);
    await purchaseButton();

    expect(screen.getByText('275 نور')).toBeTruthy();
    expect(screen.getByText('25 نور')).toBeTruthy();
    expect(screen.queryByText('شناسه اقلام سبد معتبر نیست. لطفاً آن را حذف و دوباره اضافه کنید.')).toBeNull();
    expect(screen.queryByText('در انتظار بررسی قیمت')).toBeNull();
    expect(screen.queryByText('در انتظار بررسی')).toBeNull();
});

test('سبد فقط دوره‌ای: بدون باز شدن مدال آدرس وارد مرحله پرداخت می‌شود', async () => {
    render(<CartPage />);
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(prepareCourseCart).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('ثبت آدرس تحویل سفارش')).toBeNull();
    expect(mockPush).not.toHaveBeenCalledWith('/checkout');
    expect(global.fetch.mock.calls.some(([url]) => String(url).includes('/api/profile'))).toBe(false);
});

test('سبد بدون آدرس: ثبت یک‌باره، بازخوانی پروفایل و مبلغ جدید بدون آماده‌سازی تا کلیک دوباره', async () => {
    const originalFetch = global.fetch;
    let saved = false;
    let finishProfile;
    const savedAddress = validAddress({
        addressVersion: 'ver-new', documentId: 'new-addr-doc',
        recipientName: 'رضا حسینی', province: 'خراسان رضوی', city: 'مشهد',
        fullAddress: 'مشهد، بلوار سجاد، پلاک ۱۲',
        cityLink: { documentId: 'city-mashhad', name: 'مشهد', province: { name: 'خراسان رضوی' } },
    });
    global.fetch = jest.fn((url) => {
        if (url === '/api/localities') {
            return Promise.resolve({
                ok: true,
                json: async () => ({
                    data: [{
                        name: 'خراسان رضوی',
                        cities: [{ documentId: 'city-mashhad', name: 'مشهد' }],
                    }],
                }),
            });
        }
        if (url === '/api/addresses') {
            saved = true;
            return Promise.resolve({
                ok: true,
                json: async () => ({ data: { id: 1, documentId: 'new-addr-doc', cityLink: 'city-mashhad' } }),
            });
        }
        if (String(url).includes('/api/profile') && saved) {
            return new Promise(resolve => { finishProfile = resolve; });
        }
        return Promise.resolve({
            ok: true,
            json: async () => ({ address: null }),
        });
    });

    useCartStore.setState({
        items: [
            { id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' },
        ],
    });

    const physicalPreview = {
        addressVersion: 'ver-new',
        couponCode: null,
        originalTotalInNoor: 100,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 20,
        shippingRuleLabel: 'ارسال عادی',
        priceInNoor: 120,
        items: [
            { externalId: 'prod-doc-1', externalCourseId: 'prod-doc-1', title: 'کتاب فیزیکی', type: 'product', basePriceInNoor: 100, priceInNoor: 100, quantity: 1 },
        ],
    };
    previewCourseCart.mockRejectedValueOnce(new Error('شهر آدرس باید از فهرست شهرها انتخاب شود.'))
        .mockResolvedValue(physicalPreview);
    prepareCourseCart.mockResolvedValue({
        ...physicalPreview,
        cartId: 'cart-1',
        status: 'Ready',
        priceInNoor: 120,
        balanceInNoor: 200,
        shortfallInNoor: 0,
    });

    render(<CartPage />);
    const [btn] = await screen.findAllByRole('button', { name: 'ثبت آدرس و ادامه پرداخت' });

    // کلیک روی پرداخت -> باز شدن مدال در همان صفحه
    fireEvent.click(btn);

    await waitFor(() => {
        expect(screen.getByText('ثبت آدرس تحویل سفارش')).toBeTruthy();
    });
    expect(mockPush).not.toHaveBeenCalledWith('/checkout');
    expect(prepareCourseCart).not.toHaveBeenCalled();

    // ۲. ثبت آدرس در مدال با متد POST
    fireEvent.change(screen.getByLabelText(/نام و نام خانوادگی گیرنده/), {
        target: { value: 'رضا حسینی' },
    });
    fireEvent.change(screen.getByLabelText(/شماره تماس گیرنده/), { target: { value: '09120000000' } });
    await waitFor(() => {
        expect(screen.getByLabelText(/استان/).disabled).toBe(false);
    });
    fireEvent.change(screen.getByLabelText(/استان/), {
        target: { value: 'خراسان رضوی' },
    });
    fireEvent.change(screen.getByLabelText(/شهر/), {
        target: { value: 'مشهد' },
    });
    fireEvent.change(screen.getByLabelText(/نشانی پستی کامل/), {
        target: { value: 'مشهد، بلوار سجاد، پلاک ۱۲' },
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'ثبت آدرس و ادامه پرداخت' }).find(button => button.type === 'submit'));

    await waitFor(() => expect(finishProfile).toBeDefined());
    expect(prepareCourseCart).not.toHaveBeenCalled();
    expect(previewCourseCart).toHaveBeenCalledTimes(1);
    await act(async () => finishProfile({ ok: true, json: async () => ({ address: savedAddress }) }));
    const confirm = await purchaseButton();
    expect(prepareCourseCart).not.toHaveBeenCalled();
    expect(screen.queryByText('ثبت آدرس تحویل سفارش')).toBeNull();
    expect(global.fetch.mock.calls.filter(([url]) => url === '/api/addresses')).toHaveLength(1);
    expect(previewCourseCart).toHaveBeenCalledTimes(2);
    fireEvent.click(confirm);
    await waitFor(() => expect(prepareCourseCart).toHaveBeenCalledTimes(1));
    expect(getCourseCartId).toHaveBeenCalledWith(7, [], null, expect.any(Number), expect.any(Array), 'ver-new');

    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('سبد کالای فیزیکی دارای آدرس: نمایش آدرس در سایدبار و پرداخت مستقیم بدون باز شدن مدال', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn();

    // کاربر از قبل آدرس کامل دارد
    global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({
            address: {
                ...validAddress(),
                recipientName: 'مهدی احمدی',
                fullAddress: 'اصفهان، خیابان چهارباغ، کوچه نسیم',
            },
        }),
    });

    useCartStore.setState({
        items: [
            { id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' },
        ],
    });

    const physicalPreview = {
        addressVersion: 'ver-default',
        couponCode: null,
        originalTotalInNoor: 100,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 20,
        priceInNoor: 120,
        shippingOriginLabel: 'اصفهان',
        addressSnapshot: {
            recipientName: 'مهدی احمدی',
            province: 'اصفهان',
            city: 'اصفهان',
            fullAddress: 'اصفهان، خیابان چهارباغ، کوچه نسیم',
        },
        items: [
            { externalId: 'prod-doc-1', externalCourseId: 'prod-doc-1', title: 'کتاب فیزیکی', type: 'product', basePriceInNoor: 100, priceInNoor: 100, quantity: 1 },
        ],
    };
    previewCourseCart.mockResolvedValue(physicalPreview);
    prepareCourseCart.mockResolvedValue({
        ...physicalPreview,
        cartId: 'cart-1',
        status: 'Ready',
        priceInNoor: 120,
        balanceInNoor: 200,
        shortfallInNoor: 0,
    });

    render(<CartPage />);
    const btn = await purchaseButton();

    // بررسی نمایش آدرس در سایدبار
    await waitFor(() => {
        expect(screen.getByText(/اصفهان، خیابان چهارباغ/)).toBeTruthy();
        const originEl = screen.getByText('مبدأ ارسال: اصفهان');
        expect(originEl).toBeTruthy();
        expect(originEl.closest('[class*="addressSummaryCard"]')).toBeNull();
        expect(screen.getByRole('button', { name: 'تغییر آدرس' })).toBeTruthy();
    });

    // کلیک روی پرداخت -> مستقیماً پرداخت آغاز شده و مدال مزاحم باز نمی‌شود
    fireEvent.click(btn);

    await waitFor(() => {
        expect(prepareCourseCart).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText('ثبت آدرس تحویل سفارش')).toBeNull();
    expect(mockPush).not.toHaveBeenCalledWith('/checkout');

    global.fetch = originalFetch;
});

test('زیرنویس معادل تومان در سایدبار فقط برای مبلغ قابل پرداخت نمایش داده می‌شود', async () => {
    render(<CartPage />);
    await purchaseButton();

    const subtotal = (screen.queryByText('قیمت کالاها:') || screen.getByText('جمع جزء سبد خرید:')).parentElement.querySelector('[data-testid="price-hint"]');
    expect(subtotal.getAttribute('data-hide-hint')).toBe('true');

    const total = screen.getByText('مبلغ قابل پرداخت:').parentElement.querySelector('[data-testid="price-hint"]');
    expect(total.getAttribute('data-hide-hint')).toBe('false');
});
test('نام حامل در خطای سبد و برچسب ارسال خریدار دیده نمی‌شود', async () => {
    previewCourseCart.mockResolvedValueOnce({
        addressVersion: 'ver-default',
        couponCode: null,
        originalTotalInNoor: 100,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 20,
        shippingRuleLabel: 'برآورد پستکس',
        priceInNoor: 120,
        items: [
            { externalId: 'prod-doc-1', externalCourseId: 'prod-doc-1', title: 'کتاب فیزیکی', type: 'product', basePriceInNoor: 100, priceInNoor: 100, quantity: 1 },
        ],
    });
    useCartStore.setState({
        items: [
            { id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' },
        ],
    });
    const { unmount } = render(<CartPage />);
    expect(await screen.findByText('برآورد هزینهٔ ارسال و بسته‌بندی:')).toBeTruthy();
    expect(screen.queryByText(/پستکس/)).toBeNull();
    unmount();

    previewCourseCart.mockRejectedValueOnce(new Error('برآورد هزینهٔ ارسال از پستکس ممکن نیست. Postex رد کرد.'));
    render(<CartPage />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست.');
    expect(alert.textContent).not.toMatch(/پستکس|Postex/);
});

test('خطای تنظیم ارسال فروشگاه در سایدبار با جملهٔ عمومی نشان داده می‌شود', async () => {
    previewCourseCart.mockRejectedValueOnce(new Error('خرید کالای فیزیکی تا تنظیم مبلغ ارسال فعال نیست.'));
    useCartStore.setState({
        items: [
            { id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' },
        ],
    });

    render(<CartPage />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست.');
    expect(alert.textContent).not.toContain('تنظیم مبلغ ارسال');
    expect(screen.getByRole('button', { name: 'بررسی دوباره' })).toBeTruthy();
});


test('کمبود موجودی کالا هنگام آماده‌سازی: پیام با نام کالا و تعداد مجاز نمایش داده می‌شود و سبد تغییر نمی‌کند', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ address: validAddress({ recipientName: 'گیرنده', fullAddress: 'تهران، خیابان آزادی' }) }),
    });
    const cartItems = [{ id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 3, slug: 'book' }];
    useCartStore.setState({ items: cartItems });
    previewCourseCart.mockResolvedValue({
        addressVersion: 'ver-default',
        couponCode: null, originalTotalInNoor: 300, itemDiscountInNoor: 0, couponDiscountInNoor: 0,
        shippingAmountInNoor: 0, priceInNoor: 300,
        items: [{ externalId: 'prod-doc-1', externalCourseId: 'prod-doc-1', title: 'کتاب فیزیکی', type: 'product', basePriceInNoor: 100, priceInNoor: 300, quantity: 3 }],
    });
    const stockError = Object.assign(new Error('پیام عمومی بای‌مانی'), {
        code: 'CART_STOCK_UNAVAILABLE',
        lineError: { externalId: 'prod-doc-1', reason: 'INSUFFICIENT_STOCK', availableQuantity: 1 },
    });
    prepareCourseCart.mockRejectedValue(stockError);

    render(<CartPage />);
    fireEvent.click(await purchaseButton());

    expect(await screen.findByText('از «کتاب فیزیکی» فقط 1 عدد موجود است؛ تعداد را در سبد کم کنید.')).toBeTruthy();
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toEqual(cartItems);
    global.fetch = originalFetch;
});

test('خطای شهر آدرس بدون آدرس ثبت‌شده: پیام خوانا با دکمه ثبت آدرس نمایش داده می‌شود و مدال را باز می‌کند', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn((url) => {
        if (url === '/api/localities') {
            return Promise.resolve({
                ok: true,
                json: async () => ({ data: [{ name: 'تهران', cities: [{ documentId: 'c1', name: 'تهران' }] }] }),
            });
        }
        return Promise.resolve({ ok: true, json: async () => ({ address: null }) });
    });
    previewCourseCart.mockRejectedValueOnce(new Error('شهر آدرس باید از فهرست شهرها انتخاب شود.'));
    useCartStore.setState({
        items: [
            { id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' },
        ],
    });

    render(<CartPage />);
    const promptBox = await screen.findByTestId('address-prompt-box');
    expect(promptBox.textContent).toContain('آدرس تحویل ثبت نشده است');
    expect(screen.queryByText('شهر آدرس باید از فهرست شهرها انتخاب شود.')).toBeNull();

    const addButtons = screen.getAllByRole('button', { name: 'ثبت آدرس' });
    expect(addButtons.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(addButtons[0]);

    expect(await screen.findByText('ثبت آدرس تحویل سفارش')).toBeTruthy();
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('خطای شهر آدرس با آدرس ناقص قبلی: پیام ویرایش آدرس نمایش داده می‌شود و دکمه پرداخت مدال را باز می‌کند', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn((url) => {
        if (url === '/api/localities') {
            return Promise.resolve({
                ok: true,
                json: async () => ({ data: [{ name: 'تهران', cities: [{ documentId: 'c1', name: 'تهران' }] }] }),
            });
        }
        return Promise.resolve({
            ok: true,
            json: async () => ({
                address: {
                    recipientName: 'علی رضایی',
                    fullAddress: 'تهران، خیابان انقلاب، پلاک ۱۰',
                },
            }),
        });
    });
    previewCourseCart.mockRejectedValueOnce(new Error('شهر آدرس باید از فهرست شهرها انتخاب شود.'));
    useCartStore.setState({
        items: [
            { id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' },
        ],
    });

    render(<CartPage />);
    const promptBox = await screen.findByTestId('address-prompt-box');
    expect(promptBox.textContent).toContain('آدرس تحویل نیاز به تکمیل یا ویرایش دارد');
    expect(screen.queryByText('شهر آدرس باید از فهرست شهرها انتخاب شود.')).toBeNull();

    const cta = await screen.findByRole('button', { name: 'ویرایش آدرس و ادامه پرداخت' });
    fireEvent.click(cta);

    expect(await screen.findByText('ویرایش آدرس تحویل سفارش')).toBeTruthy();
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('بازاستفاده از سبد Ready فعال سرور وقتی اقلام، تعداد، کوپن و addressVersion تطابق دارند', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
            address: {
                province: 'تهران',
                city: 'تهران',
                postalCode: null,
                fullAddress: 'تهران، خیابان ولیعصر، پلاک ۱۲',
                recipientName: 'علی رضایی',
                recipientPhone: '09123456789',
                addressVersion: 'ver-match-1',
            },
        }),
    });
    useCartStore.setState({
        items: [{ id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 2, slug: 'book' }],
        appliedCoupon: { code: 'OFF10', awaitingQuote: true },
    });
    getActiveCourseCart.mockResolvedValue({
        cartId: 'server-active-1',
        status: 'Ready',
        couponCode: 'OFF10',
        originalTotalInNoor: 200,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 20,
        shippingAmountInNoor: 0,
        priceInNoor: 180,
        balanceInNoor: 500,
        shortfallInNoor: 0,
        expiresAtUtc: new Date(Date.now() + 120000).toISOString(),
        addressVersion: 'ver-match-1',
        shippingAddress: {
            recipientName: 'علی رضایی',
            recipientPhone: '09123456789',
            province: 'تهران',
            city: 'تهران',
            fullAddress: 'تهران، خیابان ولیعصر، پلاک ۱۲',
            postalCode: null,
        },
        items: [{ externalItemId: 'prod-1', itemType: 'Product', quantity: 2, title: 'کتاب', priceInNoor: 100, purchaseStatus: 'NotPurchased' }],
    });

    render(<CartPage />);
    await waitFor(() => expect(adoptActiveCourseCart).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ cartId: 'server-active-1' }),
        expect.any(Array),
        'OFF10',
        expect.any(Number),
        'ver-match-1',
    ));
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('عدم بازاستفاده از سبد Ready فعال وقتی addressVersion تغییر کرده باشد', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
            address: {
                province: 'تهران',
                city: 'تهران',
                postalCode: null,
                fullAddress: 'تهران، خیابان آزادی، پلاک ۲۰',
                recipientName: 'علی رضایی',
                recipientPhone: '09123456789',
                addressVersion: 'ver-new-2',
            },
        }),
    });
    useCartStore.setState({
        items: [{ id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 2, slug: 'book' }],
    });
    getActiveCourseCart.mockResolvedValue({
        cartId: 'server-active-1',
        status: 'Ready',
        couponCode: null,
        originalTotalInNoor: 200,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 0,
        priceInNoor: 200,
        expiresAtUtc: new Date(Date.now() + 120000).toISOString(),
        addressVersion: 'ver-old-1',
        shippingAddress: {
            recipientName: 'علی رضایی',
            recipientPhone: '09123456789',
            province: 'تهران',
            city: 'تهران',
            fullAddress: 'تهران، خیابان ولیعصر، پلاک ۱۲',
            postalCode: null,
        },
        items: [{ externalItemId: 'prod-1', itemType: 'Product', quantity: 2, title: 'کتاب', priceInNoor: 100, purchaseStatus: 'NotPurchased' }],
    });

    const cancel = jest.fn().mockResolvedValue(undefined);
    useCartStore.setState({ cancelActiveCartBestEffort: cancel });
    render(<CartPage />);
    await waitFor(() => expect(previewCourseCart).toHaveBeenCalled());
    expect(cancel).not.toHaveBeenCalled();
    expect(prepareCourseCart).not.toHaveBeenCalled();
    expect(adoptActiveCourseCart).not.toHaveBeenCalled();
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('تغییر addressVersion کالای فیزیکی cartId تازه می‌سازد و سبد دوره همان شناسه Ready را نگه می‌دارد', async () => {
    const actual = jest.requireActual('@/lib/courseCartApi');
    getCourseCartId.mockImplementation((...args) => actual.getCourseCartId(...args));
    sessionStorage.clear();
    const address = (version) => ({
        addressVersion: version,
        recipientName: 'علی',
        recipientPhone: '09120000000',
        postalCode: '1234567890',
        fullAddress: 'تهران، خیابان ولیعصر، پلاک ۱۲',
        cityLink: { documentId: 'city-1', name: 'تهران', province: { name: 'تهران' } },
    });
    const profile = (version) => jest.fn(async (url) => {
        if (String(url).includes('/api/profile')) return { ok: true, json: async () => ({ address: address(version) }) };
        return { ok: false, json: async () => ({}) };
    });
    useCartStore.setState({
        items: [{ id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 1, slug: 'book' }],
        userId: 7,
        hydratedUserId: 7,
        appliedCoupon: null,
    });
    global.fetch = profile('ver-1');
    previewCourseCart.mockResolvedValue({ ...quote(), addressVersion: 'ver-1' });
    prepareCourseCart.mockResolvedValue({ ...ready(), addressVersion: 'ver-1' });
    const view = render(<CartPage />);
    await waitFor(() => expect(getExistingCourseCartId).toHaveBeenCalledWith(
        7, null, null, expect.any(Number), expect.any(Array), 'ver-1',
    ));
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(prepareCourseCart).toHaveBeenCalled());
    const firstId = prepareCourseCart.mock.calls.at(-1)[0].cartId;
    expect(getCourseCartId).toHaveBeenCalledWith(7, [], null, expect.any(Number), expect.any(Array), 'ver-1');
    view.unmount();

    prepareCourseCart.mockClear();
    global.fetch = profile('ver-2');
    previewCourseCart.mockResolvedValue({ ...quote(), addressVersion: 'ver-2' });
    prepareCourseCart.mockResolvedValue({ ...ready(), addressVersion: 'ver-2' });
    const nextView = render(<CartPage />);
    await waitFor(() => expect(getExistingCourseCartId).toHaveBeenCalledWith(
        7, null, null, expect.any(Number), expect.any(Array), 'ver-2',
    ));
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(prepareCourseCart).toHaveBeenCalled());
    const secondId = prepareCourseCart.mock.calls.at(-1)[0].cartId;
    expect(secondId).not.toBe(firstId);
    expect(getCourseCartId).toHaveBeenCalledWith(7, [], null, expect.any(Number), expect.any(Array), 'ver-2');
    nextView.unmount();

    sessionStorage.clear();
    prepareCourseCart.mockClear();
    getCourseCartId.mockClear();
    getCourseCartId.mockImplementation((...args) => actual.getCourseCartId(...args));
    useCartStore.setState({
        items: [{ id: 42, documentId: 'course-1', type: 'course', title: 'دوره', price: 999, quantity: 1, slug: 'course' }],
        userId: 7,
        hydratedUserId: 7,
        appliedCoupon: null,
    });
    global.fetch = profile('ver-course-1');
    previewCourseCart.mockResolvedValue(quote());
    prepareCourseCart.mockResolvedValue(ready());
    const courseView = render(<CartPage />);
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(prepareCourseCart).toHaveBeenCalled());
    const courseId = prepareCourseCart.mock.calls.at(-1)[0].cartId;
    expect(getCourseCartId).toHaveBeenCalledWith(7, ['course-1'], null, expect.any(Number), expect.any(Array), null);
    courseView.unmount();

    prepareCourseCart.mockClear();
    global.fetch = profile('ver-course-2');
    render(<CartPage />);
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(prepareCourseCart).toHaveBeenCalled());
    expect(prepareCourseCart.mock.calls.at(-1)[0].cartId).toBe(courseId);
    expect(getCourseCartId).toHaveBeenLastCalledWith(7, ['course-1'], null, expect.any(Number), expect.any(Array), null);
    delete global.fetch;
});

test('خطای پیش‌نمایش و پرداخت با reason ساختاریافته به پیام خریدار نگاشت می‌شود و بدون reason به متن برمی‌گردد', async () => {
    useCartStore.setState({
        items: [{ id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' }],
    });

    const previewErr = Object.assign(new Error('متن فنی تغییریافته در سرور'), { reason: 'VALUE_EXCEEDS_CARRIER_CAP' });
    previewCourseCart.mockRejectedValueOnce(previewErr);
    const { unmount } = render(<CartPage />);
    const previewAlert = await screen.findByRole('alert');
    expect(previewAlert.textContent).toContain('مبلغ کالاهای این سبد از سقف مجاز ارسال بیشتر است. تعداد یا اقلام را کم کنید.');
    expect(previewAlert.textContent).not.toContain('متن فنی تغییریافته');
    unmount();

    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
            address: {
                ...validAddress(),
                recipientName: 'گیرنده',
                recipientPhone: '09120000000',
                fullAddress: 'تهران، خیابان آزادی، پلاک ۱',
                cityLink: { documentId: 'c1', name: 'تهران', province: { name: 'تهران' } },
            },
        }),
    });
    previewCourseCart.mockResolvedValue({
        addressVersion: 'ver-default',
        couponCode: null, originalTotalInNoor: 100, itemDiscountInNoor: 0, couponDiscountInNoor: 0,
        shippingAmountInNoor: 10, priceInNoor: 110,
        items: [{ externalId: 'prod-doc-1', externalCourseId: 'prod-doc-1', title: 'کتاب فیزیکی', type: 'product', basePriceInNoor: 100, priceInNoor: 100, quantity: 1 }],
    });
    const checkoutErr = Object.assign(new Error('any raw checkout error'), { reason: 'MULTIPLE_ORIGINS' });
    prepareCourseCart.mockRejectedValueOnce(checkoutErr);

    const view2 = render(<CartPage />);
    fireEvent.click(await purchaseButton());
    expect(await screen.findByText('مبدأهای ارسال سبد تغییر کرده‌اند. مبلغ جدید را بررسی و دوباره تأیید کنید.')).toBeTruthy();
    view2.unmount();

    // رفتار بازگشت (fallback) برای خطای بدون reason
    prepareCourseCart.mockRejectedValueOnce(new Error('آدرس ارسال معتبر نیست.'));
    render(<CartPage />);
    fireEvent.click(await purchaseButton());
    expect(await screen.findByText('آدرس تحویل نیاز به تکمیل یا ویرایش دارد')).toBeTruthy();

    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('کافی بودن نور: پیام تأیید نمایش داده می‌شود، هشدار VPN و درگاه پرداخت نشان داده نمی‌شوند', async () => {
    let finishPrepare;
    prepareCourseCart.mockImplementation(() => new Promise((resolve) => { finishPrepare = resolve; }));
    getWalletBalanceWithByeMoney.mockResolvedValue({ success: true, balance: 150 });
    render(<CartPage />);

    const btn = await purchaseButton();
    expect(screen.getByText('موجودی کیف نور برای این خرید کافی است')).toBeTruthy();
    expect(screen.getByText('پرداخت مستقیم از کیف نور')).toBeTruthy();
    expect(screen.queryByText(/فیلترشکن \(VPN\)/)).toBeNull();
    expect(screen.queryByText('کسری قابل پرداخت آنلاین:')).toBeNull();

    fireEvent.click(btn);
    expect(await screen.findByRole('button', { name: 'در حال پرداخت با کیف نور...' })).toBeTruthy();
    expect(screen.queryByText('در حال اتصال به درگاه پرداخت...')).toBeNull();

    await act(async () => finishPrepare(ready(150, 0)));
});

test('کسری موجودی و کالای رایگان با هزینه ارسال: هشدار VPN و اتصال به درگاه نمایش داده می‌شوند', async () => {
    let finishPrepare;
    prepareCourseCart.mockImplementation(() => new Promise((resolve) => { finishPrepare = resolve; }));
    getWalletBalanceWithByeMoney.mockResolvedValue({ success: true, balance: 50 });
    const { unmount } = render(<CartPage />);

    const payBtn = await screen.findByRole('button', { name: 'پرداخت آنلاین و خرید' });
    expect(screen.getByText('کسری قابل پرداخت آنلاین:')).toBeTruthy();
    expect(screen.getByText(/فیلترشکن \(VPN\)/)).toBeTruthy();

    fireEvent.click(payBtn);
    expect(await screen.findByRole('button', { name: 'در حال اتصال به درگاه پرداخت...' })).toBeTruthy();
    await act(async () => finishPrepare(ready(150, 100)));
    unmount();

    // کالای فیزیکی با قیمت 0 ولی هزینه ارسال 25 نور (مبلغ قابل پرداخت 25) و موجودی 0
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ address: { recipientName: 'علی', fullAddress: 'تهران، خیابان آزادی، پلاک ۱' } }),
    });
    useCartStore.setState({
        items: [{ id: 10, documentId: 'prod-free', type: 'product', title: 'کتاب هدیه', price: 0, quantity: 1, slug: 'gift' }],
    });
    previewCourseCart.mockResolvedValue({
        couponCode: null,
        originalTotalInNoor: 0,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 25,
        priceInNoor: 25,
        items: [{ externalId: 'prod-free', externalCourseId: 'prod-free', title: 'کتاب هدیه', type: 'product', basePriceInNoor: 0, priceInNoor: 0, quantity: 1 }],
    });
    getWalletBalanceWithByeMoney.mockResolvedValue({ success: true, balance: 0 });
    render(<CartPage />);
    await screen.findByRole('button', { name: 'پرداخت آنلاین و خرید' });
    expect(screen.getByText(/فیلترشکن \(VPN\)/)).toBeTruthy();
    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('رویداد light-updated پس از شارژ نور، سبد را بلافاصله به خرید با کیف نور تغییر می‌دهد', async () => {
    getWalletBalanceWithByeMoney
        .mockResolvedValueOnce({ success: true, balance: 50 })
        .mockResolvedValue({ success: true, balance: 200 });
    render(<CartPage />);

    await screen.findByRole('button', { name: 'پرداخت آنلاین و خرید' });
    expect(screen.getByText(/فیلترشکن \(VPN\)/)).toBeTruthy();

    await act(async () => {
        window.dispatchEvent(new CustomEvent('light-updated', { detail: { balance: 200 } }));
    });

    await purchaseButton();
    expect(screen.getByText('موجودی کیف نور برای این خرید کافی است')).toBeTruthy();
    expect(screen.queryByText(/فیلترشکن \(VPN\)/)).toBeNull();
    expect(screen.queryByText('کسری قابل پرداخت آنلاین:')).toBeNull();
});

test('سبد رایگان برای کالای فیزیکی و دوره: عنوان دکمه و متن پردازش بدون اشاره به درگاه و VPN است', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ address: validAddress() }),
    });
    let finishPrepare;
    prepareCourseCart.mockImplementation(() => new Promise((resolve) => { finishPrepare = resolve; }));

    useCartStore.setState({
        items: [{ id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 1, slug: 'book' }],
        appliedCoupon: { code: 'FREE100' },
    });
    previewCourseCart.mockResolvedValue({
        addressVersion: 'ver-default',
        couponCode: 'FREE100',
        originalTotalInNoor: 100,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 100,
        shippingAmountInNoor: 0,
        priceInNoor: 0,
        items: [{ externalId: 'prod-1', externalCourseId: 'prod-1', title: 'کتاب', type: 'product', basePriceInNoor: 100, priceInNoor: 0, quantity: 1 }],
    });

    const { unmount } = render(<CartPage />);
    const freeProductBtn = await screen.findByRole('button', { name: 'ثبت سفارش رایگان' });
    expect(screen.queryByText(/فیلترشکن \(VPN\)/)).toBeNull();
    expect(screen.queryByText('پرداخت امن و مطمئن')).toBeNull();
    fireEvent.click(freeProductBtn);
    expect(await screen.findByRole('button', { name: 'در حال ثبت سفارش رایگان...' })).toBeTruthy();
    await act(async () => finishPrepare({ cartId: 'cart-1', status: 'Ready', priceInNoor: 0, balanceInNoor: 0, shortfallInNoor: 0, addressVersion: 'ver-default' }));
    unmount();

    // حالت دوره رایگان
    useCartStore.setState({
        items: [{ id: 42, documentId: 'course-1', type: 'course', title: 'دوره', price: 150, quantity: 1, slug: 'course' }],
        appliedCoupon: { code: 'FREE100' },
    });
    previewCourseCart.mockResolvedValue({
        couponCode: 'FREE100',
        originalTotalInNoor: 150,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 150,
        priceInNoor: 0,
        courses: [{ externalCourseId: 'course-1', title: 'دوره', basePriceInNoor: 150, priceInNoor: 0 }],
    });
    prepareCourseCart.mockImplementation(() => new Promise((resolve) => { finishPrepare = resolve; }));
    render(<CartPage />);
    const freeCourseBtn = await screen.findByRole('button', { name: 'ثبت‌نام و دسترسی رایگان' });
    fireEvent.click(freeCourseBtn);
    expect(await screen.findByRole('button', { name: 'در حال ثبت‌نام...' })).toBeTruthy();
    await act(async () => finishPrepare({ cartId: 'cart-1', status: 'Ready', priceInNoor: 0, balanceInNoor: 0, shortfallInNoor: 0 }));

    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('تفکیک حالت در حال بررسی موجودی و خطای دریافت موجودی کیف نور', async () => {
    let resolveWallet;
    getWalletBalanceWithByeMoney.mockImplementation(() => new Promise((resolve) => { resolveWallet = resolve; }));
    render(<CartPage />);

    const loadingBtn = await screen.findByRole('button', { name: 'در حال بررسی موجودی...' });
    expect(loadingBtn.disabled).toBe(true);
    expect(screen.getByText('در حال بررسی...')).toBeTruthy();
    expect(screen.queryByText('در دسترس نیست؛ هنگام پرداخت بررسی می‌شود')).toBeNull();

    await act(async () => resolveWallet({ success: false }));
    const continueBtn = await screen.findByRole('button', { name: 'ادامه پرداخت' });
    expect(screen.getByText('در دسترس نیست؛ هنگام پرداخت بررسی می‌شود')).toBeTruthy();

    let finishPrepare;
    prepareCourseCart.mockImplementation(() => new Promise((resolve) => { finishPrepare = resolve; }));
    fireEvent.click(continueBtn);
    expect(await screen.findByRole('button', { name: 'در حال بررسی موجودی و سفارش...' })).toBeTruthy();
    await act(async () => finishPrepare(ready(150, 0)));
});

test('ویرایش آدرس از سایدبار بدون شروع خودکار پرداخت انجام می‌شود', async () => {
    const originalFetch = global.fetch;
    const oldAddress = validAddress({ documentId: 'addr-1', addressVersion: 'old-ver', fullAddress: 'تهران، خیابان انقلاب، پلاک ۱۰' });
    const newAddress = { ...oldAddress, addressVersion: 'new-ver', fullAddress: 'تهران، خیابان انقلاب، پلاک ۲۰' };
    let saved = false;
    let staleRead = true;
    global.fetch = jest.fn((url) => {
        if (url === '/api/localities') {
            return Promise.resolve({
                ok: true,
                json: async () => ({
                    data: [{ name: 'تهران', cities: [{ documentId: 'city-1', name: 'تهران' }] }],
                }),
            });
        }
        if (url === '/api/addresses/addr-1') {
            saved = true;
            return Promise.resolve({
                ok: true,
                json: async () => ({ data: { id: 1, documentId: 'addr-1', cityLink: 'city-1' } }),
            });
        }
        const address = saved && !staleRead ? newAddress : oldAddress;
        return Promise.resolve({
            ok: true,
            json: async () => ({
                address,
            }),
        });
    });

    useCartStore.setState({
        items: [{ id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 1, slug: 'book' }],
    });
    const addressPreview = {
        addressVersion: 'old-ver',
        couponCode: null,
        originalTotalInNoor: 100,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 20,
        priceInNoor: 120,
        items: [{ externalId: 'prod-1', externalCourseId: 'prod-1', title: 'کتاب', type: 'product', basePriceInNoor: 100, priceInNoor: 100, quantity: 1 }],
    };
    previewCourseCart.mockResolvedValueOnce(addressPreview).mockResolvedValue({ ...addressPreview, addressVersion: 'new-ver' });

    render(<CartPage />);
    const changeAddressBtn = await screen.findByRole('button', { name: 'تغییر آدرس' });
    fireEvent.click(changeAddressBtn);

    const saveBtn = await screen.findByRole('button', { name: 'ذخیره آدرس' });
    expect(screen.queryByRole('button', { name: 'ثبت آدرس و ادامه پرداخت' })).toBeNull();
    await waitFor(() => expect(screen.getByLabelText(/استان/).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText(/استان/), { target: { value: 'تهران' } });
    fireEvent.change(screen.getByLabelText(/شهر/), { target: { value: 'تهران' } });
    fireEvent.change(screen.getByLabelText(/نشانی پستی کامل/), { target: { value: newAddress.fullAddress } });
    fireEvent.click(saveBtn);

    await waitFor(() => expect(screen.queryByRole('button', { name: 'ذخیره آدرس' })).toBeNull());
    const retry = await screen.findByRole('button', { name: 'بررسی مجدد آدرس' });
    expect(previewCourseCart).toHaveBeenCalledTimes(1);
    expect(prepareCourseCart).not.toHaveBeenCalled();
    staleRead = false;
    fireEvent.click(retry);
    await purchaseButton();
    expect(screen.getByText(/پلاک ۲۰/)).toBeTruthy();
    expect(global.fetch.mock.calls.filter(([url]) => url === '/api/addresses/addr-1')).toHaveLength(1);
    expect(prepareCourseCart).not.toHaveBeenCalled();

    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('پیش‌نمایش فیزیکی تا دریافت پروفایل منتظر می‌ماند و خطای خواندن را نبود آدرس تلقی نمی‌کند', async () => {
    let resolveProfile;
    global.fetch = jest.fn(async (url) => {
        if (String(url).includes('/api/profile')) return new Promise(resolve => { resolveProfile = resolve; });
        return { ok: false, json: async () => ({}) };
    });
    useCartStore.setState({ items: [{ id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 1 }] });
    render(<CartPage />);
    await waitFor(() => expect(resolveProfile).toBeDefined());
    expect(previewCourseCart).not.toHaveBeenCalled();
    await act(async () => resolveProfile({ ok: false, json: async () => ({}) }));
    const retry = await screen.findByRole('button', { name: 'بررسی مجدد آدرس' });
    expect(screen.queryByTestId('address-prompt-box')).toBeNull();
    expect(prepareCourseCart).not.toHaveBeenCalled();
    fireEvent.click(retry);
    await waitFor(() => expect(global.fetch.mock.calls.filter(([url]) => String(url).includes('/api/profile'))).toHaveLength(2));
    previewCourseCart.mockResolvedValue({ ...quote(), addressVersion: 'ver-default' });
    await act(async () => resolveProfile({ ok: true, json: async () => ({ address: validAddress() }) }));
    await purchaseButton();
    expect(prepareCourseCart).not.toHaveBeenCalled();
});

test('سبد چندمبدأیی نسخه آدرس متفاوت در پیشنهاد را نمی‌پذیرد و فقط پیش‌نمایش تازه می‌گیرد', async () => {
    let latest = false;
    const items = [
        { id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 1, shippingOrigin: { originId: 'origin-a', label: 'الف' } },
        { id: 11, documentId: 'prod-2', type: 'product', title: 'کالا', price: 100, quantity: 1, shippingOrigin: { originId: 'origin-b', label: 'ب' } },
    ];
    useCartStore.setState({ items });
    global.fetch = jest.fn(async (url) => {
        if (String(url).includes('/api/profile')) return { ok: true, json: async () => ({ address: validAddress() }) };
        if (url === '/api/checkout-batches/preview') {
            return { ok: true, json: async () => ({ route: 'Batch', quote: {
                addressVersion: latest ? 'ver-default' : 'old-version',
                couponCode: null,
                groups: items.map(item => ({ groupKey: item.shippingOrigin.originId, shippingOriginId: item.shippingOrigin.originId, items: [], totals: { shippingAmountInNoor: 10 } })),
                totals: { originalTotalInNoor: 200, itemDiscountInNoor: 0, couponDiscountInNoor: 0, shippingAmountInNoor: 20, priceInNoor: 220 },
            } }) };
        }
        return { ok: false, json: async () => ({}) };
    });
    render(<CartPage />);
    const retry = await screen.findByRole('button', { name: 'بررسی مجدد آدرس' });
    latest = true;
    fireEvent.click(retry);
    await screen.findByRole('button', { name: /خرید با کیف نور.*سفارش/ });
    expect(global.fetch.mock.calls.filter(([url]) => url === '/api/checkout-batches/preview')).toHaveLength(2);
    expect(global.fetch.mock.calls.some(([url]) => url === '/api/checkout-batches/checkout')).toBe(false);
    expect(prepareCourseCart).not.toHaveBeenCalled();
});

test('گروه‌بندی و هزینه ارسال از سرور حتی با مبدأهای متفاوت کش مرورگر نمایش داده می‌شوند', async () => {
    const items = [
        { id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 999, quantity: 1, shippingOrigin: { originId: 'old-a', label: 'قدیمی الف' } },
        { id: 11, documentId: 'prod-2', type: 'product', title: 'کالا', price: 999, quantity: 1, shippingOrigin: { originId: 'old-b', label: 'قدیمی ب' } },
    ];
    useCartStore.setState({ items });
    global.fetch = jest.fn(async url => {
        if (String(url).includes('/api/profile')) return { ok: true, json: async () => ({ address: validAddress() }) };
        if (url === '/api/checkout-batches/preview') return { ok: true, json: async () => ({ route: 'Batch', quote: {
            addressVersion: 'ver-default', couponCode: null,
            groups: items.map((item, i) => ({
                groupKey: 'new-' + i, shippingOriginId: 'new-' + i, shippingOriginLabel: i === 0 ? 'تبریز' : 'شیراز',
                items: [{ type: 'product', externalId: item.documentId, quantity: 1, basePriceInNoor: 100, priceInNoor: 100 }],
                totals: { shippingAmountInNoor: 10 + i },
            })),
            totals: { originalTotalInNoor: 200, itemDiscountInNoor: 0, couponDiscountInNoor: 0, shippingAmountInNoor: 21, priceInNoor: 221 },
        } }) };
        return { ok: false, json: async () => ({}) };
    });
    render(<CartPage />);
    expect(await screen.findByTestId('shipment-group-new-0')).toBeTruthy();
    expect(screen.getByTestId('shipment-group-new-1')).toBeTruthy();
    expect(screen.queryByTestId('shipment-group-old-a')).toBeNull();
    expect(screen.queryByText('999 نور')).toBeNull();
    expect(screen.getAllByText('221 نور').length).toBeGreaterThan(0);
});

test('تغییر آدرس بین پیش‌نمایش و prepare حتی با مبلغ یکسان اجرای پرداخت را متوقف می‌کند', async () => {
    let changed = false;
    global.fetch = jest.fn(async (url) => String(url).includes('/api/profile')
        ? { ok: true, json: async () => ({ address: validAddress({ addressVersion: changed ? 'ver-next' : 'ver-default' }) }) }
        : { ok: false, json: async () => ({}) });
    useCartStore.setState({ items: [{ id: 10, documentId: 'prod-1', type: 'product', title: 'کتاب', price: 100, quantity: 1 }] });
    previewCourseCart.mockImplementation(async () => ({ ...quote(), addressVersion: changed ? 'ver-next' : 'ver-default' }));
    prepareCourseCart.mockImplementation(async () => {
        changed = true;
        return { ...ready(), addressVersion: 'ver-next' };
    });
    render(<CartPage />);
    fireEvent.click(await purchaseButton());
    await waitFor(() => expect(global.fetch.mock.calls.filter(([url]) => String(url).includes('/api/profile'))).toHaveLength(2));
    await purchaseButton();
    expect(prepareCourseCart).toHaveBeenCalledTimes(1);
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
});

test('حالت پردازش خطای پیش‌نمایش و پاک‌شدن خطا هنگام تغییر اقلام سبد', async () => {
    let finishPrepare;
    previewCourseCart.mockRejectedValue(new Error('ظرفیت کوپن تکمیل است.'));
    prepareCourseCart.mockImplementation(() => new Promise((resolve) => { finishPrepare = resolve; }));

    render(<CartPage />);
    const retryBtn = await screen.findByRole('button', { name: 'بررسی و ادامه پرداخت' });
    fireEvent.click(retryBtn);
    expect(await screen.findByRole('button', { name: 'در حال بررسی قیمت سبد...' })).toBeTruthy();

    await act(async () => finishPrepare(ready(200, 0)));
    await screen.findByText(/مبلغ معتبر سبد دریافت شد/);

    // تغییر اقلام سبد باید errorMessage قبلی را پاک کند
    previewCourseCart.mockResolvedValue(quote(150));
    await act(async () => {
        useCartStore.setState({ items: [{ id: 55, documentId: 'course-2', type: 'course', title: 'دوره دوم', price: 150, quantity: 1, slug: 'c2' }] });
    });
    expect(screen.queryByText(/مبلغ معتبر سبد دریافت شد/)).toBeNull();
});

test('قلم غیرقابل‌پرداخت دکمه قدیمی شتاب را نشان نمی‌دهد و دکمه را غیرفعال می‌کند', async () => {
    useCartStore.setState({
        items: [{ id: 99, type: 'unknown_type', title: 'قلم نامعتبر', price: 100, quantity: 1, slug: 'bad' }],
    });
    render(<CartPage />);

    const btn = await screen.findByRole('button', { name: 'حذف قلم غیرقابل‌پرداخت برای ادامه' });
    expect(btn.disabled).toBe(true);
    expect(screen.queryByText(/پرداخت آنلاین شتاب/)).toBeNull();
    expect(screen.queryByText(/فیلترشکن \(VPN\)/)).toBeNull();
    expect(screen.getByText(/سبد شامل قلمی است که قابل پرداخت نیست/)).toBeTruthy();
});

test('سایدبار تسویه سفارش: عنوان تسویه سفارش، باکس موجودی کیف نور در بالا و نمایش جداگانه تحویل‌گیرنده زیر آدرس', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
            address: {
                recipientName: 'مهدی احمدی',
                province: 'اصفهان',
                city: 'اصفهان',
                fullAddress: 'اصفهان، خیابان چهارباغ، کوچه نسیم',
            },
        }),
    });

    useCartStore.setState({
        items: [
            { id: 10, documentId: 'prod-doc-1', type: 'product', title: 'کتاب فیزیکی', price: 100, quantity: 1, slug: 'book' },
        ],
    });
    previewCourseCart.mockResolvedValue({
        couponCode: null,
        originalTotalInNoor: 100,
        itemDiscountInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 20,
        priceInNoor: 120,
        addressSnapshot: {
            recipientName: 'مهدی احمدی',
            province: 'اصفهان',
            city: 'اصفهان',
            fullAddress: 'اصفهان، خیابان چهارباغ، کوچه نسیم',
        },
        items: [
            { externalId: 'prod-doc-1', externalCourseId: 'prod-doc-1', title: 'کتاب فیزیکی', type: 'product', basePriceInNoor: 100, priceInNoor: 100, quantity: 1 },
        ],
    });

    render(<CartPage />);

    expect(await screen.findByRole('heading', { name: 'تسویه سفارش' })).toBeTruthy();
    const walletBox = screen.getByTestId('wallet-summary-box');
    const subtotalLabel = screen.getByText('قیمت کالاها:');
    expect(walletBox.compareDocumentPosition(subtotalLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const addressText = screen.getByText('اصفهان، خیابان چهارباغ، کوچه نسیم');
    expect(addressText.textContent).not.toContain('مهدی احمدی');
    expect(addressText.textContent).not.toContain('اصفهان، اصفهان');
    expect(screen.getByText('تحویل‌گیرنده: مهدی احمدی')).toBeTruthy();

    if (originalFetch) global.fetch = originalFetch;
    else delete global.fetch;
});

test('خطای 409 CART_CONFLICT سبد را با GET /api/carts/{cartId} بازخوانی می‌کند حتی وقتی active تهی است', async () => {
    const conflictErr = Object.assign(new Error('تعارض نسخه رزرو'), { status: 409, code: 'CART_CONFLICT' });
    prepareCourseCart.mockRejectedValueOnce(conflictErr);
    getActiveCourseCart.mockResolvedValue(null);
    getCourseCart.mockResolvedValueOnce({
        ...ready(150, 0),
        cartId: 'cart-1',
        status: 'Failed',
        reservationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });

    render(<CartPage />);
    const btn = await purchaseButton();
    fireEvent.click(btn);

    await waitFor(() => expect(getCourseCart).toHaveBeenCalledWith('cart-1', 'jwt'));
    expect(prepareCourseCart).toHaveBeenCalledTimes(1);
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
});

test('خطای 409 CART_CONFLICT با بازگشت سبد Failed دارای مبلغ صفر، پیش‌نمایش را رایگان و دکمه را ثبت سفارش رایگان نمی‌کند', async () => {
    const conflictErr = Object.assign(new Error('محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست.'), {
        status: 409,
        code: 'CART_CONFLICT',
        reason: 'CARRIER_UNAVAILABLE',
    });
    prepareCourseCart.mockRejectedValueOnce(conflictErr);
    getActiveCourseCart.mockResolvedValue(null);
    getCourseCart.mockResolvedValueOnce({
        cartId: 'cart-1',
        status: 'Failed',
        reservationId: 'cart-1',
        items: [],
        originalTotalInNoor: 0,
        couponDiscountInNoor: 0,
        shippingAmountInNoor: 0,
        priceInNoor: 0,
        shortfallInNoor: 0,
        amountRial: 0,
    });

    render(<CartPage />);
    const btn = await purchaseButton();
    fireEvent.click(btn);

    await waitFor(() => expect(getCourseCart).toHaveBeenCalledWith('cart-1', 'jwt'));
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'ثبت سفارش رایگان' })).toBeNull();
    expect(screen.queryByText('رایگان')).toBeNull();
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
});

test('خطای 409 ACTIVE_CHECKOUT فقط وضعیت فعال را بازخوانی می‌کند و بدون کلیک کاربر جایگزین نمی‌کند', async () => {
    const activeErr = Object.assign(new Error('خرید فعال دیگری ثبت است'), { status: 409, code: 'ACTIVE_CHECKOUT' });
    prepareCourseCart.mockRejectedValueOnce(activeErr);
    getActiveCourseCart
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
            cartId: '22222222-2222-4222-8222-222222222222',
            reservationId: '33333333-3333-4333-8333-333333333333',
            status: 'Ready',
            topUpRequestId: null,
        });

    render(<CartPage />);
    const btn = await purchaseButton();
    fireEvent.click(btn);

    await waitFor(() => expect(getActiveCourseCart).toHaveBeenCalledTimes(2));
    expect(prepareCourseCart).toHaveBeenCalledTimes(1);
    expect(executeNoorCartPurchase).not.toHaveBeenCalled();
});
