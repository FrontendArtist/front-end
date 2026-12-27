import { render, screen, fireEvent } from '@testing-library/react';
import CheckoutResultPage from './page';
import useCourseCheckoutResult from '@/hooks/useCourseCheckoutResult';
import { useSearchParams } from 'next/navigation';
import { buildReviewNoticeText } from '@/lib/reviewNotice';

jest.mock('next/navigation', () => ({ useSearchParams: jest.fn() }));
jest.mock('@/hooks/useCompletedOrderCart', () => jest.fn());
jest.mock('@/hooks/useCourseCheckoutResult', () => jest.fn());
jest.mock('./page.module.scss', () => ({
    card: 'card',
    success: 'success',
    failed: 'failed',
    cancel: 'cancel',
    financialReview: 'financialReview',
    pending: 'pending',
    pendingBadge: 'pendingBadge',
    primaryButton: 'primaryButton',
    textLink: 'textLink',
    itemsSectionHeader: 'itemsSectionHeader'
}));

test('پیام در حال بررسی عدد آستانهٔ غیر ۳۰ را از تنظیم می‌گیرد', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ noCallbackMinutes: 45 }) });
    useSearchParams.mockReturnValue(new URLSearchParams('status=financial_review'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'financialReview', isUnderReview: true, paid: false, courses: [], receipts: [] });
    render(<CheckoutResultPage />);
    try {
        expect((await screen.findAllByText(/حدود ۴۵ دقیقه صبر کنید/)).length).toBeGreaterThanOrEqual(1);
    } finally {
        global.fetch = originalFetch;
    }
});

beforeEach(() => {
    useSearchParams.mockReturnValue(new URLSearchParams('status=success&orderType=light_topup&topUpId=topup-1'));
});

test('شارژ موفق با تحویل ناموفق، دوره را فعال‌شده نمایش نمی‌دهد', () => {
    useCourseCheckoutResult.mockReturnValue({ phase: 'activating', paid: true, courses: [{ externalItemId: 'course-1', purchaseStatus: 'DeliveryPending' }] });
    render(<CheckoutResultPage />);
    expect(screen.getByText('در حال بررسی و فعال‌سازی دوره‌ها…')).toBeTruthy();
    expect(screen.getByRole('heading').closest('.card').className).not.toContain('success');
    expect(screen.queryByText('خرید موفق؛ دوره‌ها فعال شدند')).toBeNull();
    expect(screen.queryByText(/پرداخت مجدد/)).toBeNull();
});

test('شکست خرید پس از شارژ، تکمیل‌نشدن خرید را صریح نمایش می‌دهد', () => {
    useCourseCheckoutResult.mockReturnValue({ phase: 'incomplete', paid: true, courses: [{ externalItemId: 'course-1', purchaseStatus: 'PurchaseIncomplete' }] });
    render(<CheckoutResultPage />);
    expect(screen.getByText(/اما خرید دوره تکمیل نشده است/)).toBeTruthy();
    expect(screen.queryByText('خرید موفق؛ دوره‌ها فعال شدند')).toBeNull();
});

test('سابقه پرداخت با دسترسی حذف‌شده، پیام موفقیت و ظاهر موفق ندارد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('source=noor&cartId=bea58246-fa9b-4366-9f90-acf871a4244a'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'accessMissing', paid: true,
        courses: [{ externalItemId: 'course-1', purchaseStatus: 'AccessMissing' }] });
    render(<CheckoutResultPage />);
    expect(screen.getByText(/سابقه خرید در سامانه مالی وجود دارد/)).toBeTruthy();
    expect(screen.queryByText('خرید موفق؛ دوره‌ها فعال شدند')).toBeNull();
    expect(screen.getByRole('heading').closest('.card').className).not.toContain('success');
    expect(screen.queryByText(/پرداخت مجدد/)).toBeNull();
});

test('پارامتر موفق در نشانی بدون استعلام موفق سرور، تأیید خرید یا شارژ نمی‌سازد', () => {
    useCourseCheckoutResult.mockReturnValue({ phase: 'unknown', courses: [] });
    render(<CheckoutResultPage />);
    expect(screen.getByText('وضعیت پرداخت در حال بررسی است')).toBeTruthy();
    expect(screen.queryByText('نور شارژشده به کیف نور شما اضافه شد.')).toBeNull();
});

test('نتیجه موقت بازگشت از درگاه امکان پرداخت مجدد دارد و بعد از تأیید به موفقیت تبدیل می‌شود', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('status=pending_sync&orderType=light_topup&topUpId=topup-1'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'paymentPending', paid: false, courses: [], receipts: [] });
    const { rerender } = render(<CheckoutResultPage />);
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    expect(screen.getByRole('link', { name: 'بازگشت به سبد و پرداخت مجدد' })).toBeTruthy();
    useCourseCheckoutResult.mockReturnValue({ phase: 'standalone', paid: true, courses: [], receipts: [] });
    rerender(<CheckoutResultPage />);
    expect(screen.getByText('پرداخت با موفقیت انجام شد')).toBeTruthy();
    expect(screen.queryByText('پرداخت در حال بررسی و همگام‌سازی است')).toBeNull();
});

test('پایان مهلت استعلام در مسیر تک‌مبدأ وضعیت نیازمند پیگیری و دکمه به‌روزرسانی نمایش می‌دهد', () => {
    const refresh = jest.fn();
    useSearchParams.mockReturnValue(new URLSearchParams('status=pending_sync&orderType=light_topup&topUpId=topup-1'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'unknown',
        paid: false,
        pollingTimedOut: true,
        refresh,
        courses: [],
        receipts: [],
    });
    render(<CheckoutResultPage />);
    expect(screen.getByText('وضعیت پرداخت نیازمند پیگیری است')).toBeTruthy();
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'به‌روزرسانی وضعیت' }));
    expect(refresh).toHaveBeenCalledTimes(1);
});

test('فقط تحویل تأییدشده، موفقیت فعال‌سازی نشان می‌دهد', () => {
    useCourseCheckoutResult.mockReturnValue({ phase: 'completed', paid: true, courses: [{ externalItemId: 'course-1', purchaseStatus: 'Completed' }] });
    render(<CheckoutResultPage />);
    expect(screen.getByText('خرید موفق؛ دوره‌ها فعال شدند')).toBeTruthy();
});

test('شکست قطعی خرید دوره راه بازگشت به همان سبد و پرداخت مجدد دارد', () => {
    useCourseCheckoutResult.mockReturnValue({ phase: 'paymentFailed', paid: false,
        courses: [{ externalItemId: 'course-1', purchaseStatus: 'PurchaseIncomplete' }] });
    render(<CheckoutResultPage />);
    expect(screen.getByRole('link', { name: 'بازگشت به سبد خرید و پرداخت مجدد' }).getAttribute('href')).toBe('/cart');
    expect(screen.getByText('پرداخت تأیید نشد')).toBeTruthy();
    expect(screen.queryByText(/تا مشخص‌شدن نتیجه دوباره پرداخت نکنید/)).toBeNull();
});

test('انصراف تأییدشده با پیام پرداخت نامعلوم نمایش داده نمی‌شود', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('status=cancel&orderType=light_topup&topUpId=topup-1'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'paymentFailed', paid: false,
        courses: [{ externalItemId: 'course-1', purchaseStatus: 'NotPurchased' }] });
    render(<CheckoutResultPage />);
    expect(screen.getByText('لغو شده توسط کاربر')).toBeTruthy();
    expect(screen.queryByText('در حال پیگیری')).toBeNull();
});

test('شارژ با نتیجه نامعلوم، شکست قطعی یا برگشت تضمین‌شده نشان نمی‌دهد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('status=failed&orderType=light_topup&topUpId=topup-1'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'paymentPending', paid: false, courses: [] });
    render(<CheckoutResultPage />);
    expect(screen.getByText('در حال پیگیری')).toBeTruthy();
    expect(screen.getByText(/نتیجهٔ شارژ یا برگشت وجه هنوز قطعی نیست/)).toBeTruthy();
    expect(screen.queryByText('ناموفق')).toBeNull();
    expect(screen.queryByText(/۷۲ ساعت/)).toBeNull();
});

test('بازگشت از پرداخت موفق با استعلام در حال پردازش، وضعیت ناموفق نشان نمی‌دهد و حالت در انتظار فعال‌سازی نمایش می‌دهد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('orderType=light_topup&topUpId=topup-1&status=success&refNum=mock-ref'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'checking', courses: [], receipts: [] });
    render(<CheckoutResultPage />);
    expect(screen.getByRole('heading').closest('.card').className).not.toContain('failed');
    expect(screen.getByRole('heading').closest('.card').className).toContain('pending');
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    expect(screen.queryByText(/اگر مبلغ از حسابتان کسر شده/)).toBeNull();
    expect(screen.getByText(/در حال استعلام پرداخت و فعال‌سازی دوره/)).toBeTruthy();
});

test('بین پایان تشخیص دسته سفارش و آغاز استعلام شارژ، حتی یک فریم ناموفق نمایش داده نمی‌شود', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('status=success&orderType=light_topup&topUpId=topup-1'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'idle', courses: [], receipts: [] });
    const { rerender } = render(<CheckoutResultPage />);
    expect(screen.getByRole('heading').closest('.card').className).toContain('pending');
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    expect(screen.queryByText('پرداخت موفق؛ در حال فعال‌سازی')).toBeNull();
    useCourseCheckoutResult.mockReturnValue({ phase: 'unknown', paid: true, courses: [], receipts: [] });
    rerender(<CheckoutResultPage />);
    expect(screen.getByRole('heading').closest('.card').className).toContain('pending');
    useCourseCheckoutResult.mockReturnValue({ phase: 'standalone', paid: true, courses: [], receipts: [] });
    rerender(<CheckoutResultPage />);
    expect(screen.getByText('پرداخت با موفقیت انجام شد')).toBeTruthy();
});

test('سبد دارای شناسه با وضعیت اولیه idle یا URL بدون نتیجه شکست قطعی ندارد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('cartId=cart-1&status=failed'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'idle', courses: [], receipts: [] });
    render(<CheckoutResultPage />);
    expect(screen.getByRole('heading').closest('.card').className).toContain('pending');
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
});

test('قطع استرپی پس از تأیید مالی، پرداخت را دوباره به وضعیت نیازمند پرداخت مجدد نمی‌برد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('status=pending_sync&orderType=light_topup&topUpId=topup-1'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'unknown', paid: true, courses: [], receipts: [] });
    const { rerender } = render(<CheckoutResultPage />);
    expect(screen.getByRole('heading').closest('.card').className).toContain('pending');
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    expect(screen.queryByRole('link', { name: 'بازگشت به سبد و پرداخت مجدد' })).toBeNull();
    useCourseCheckoutResult.mockReturnValue({ phase: 'pendingSync', paid: true, courses: [], receipts: [] });
    rerender(<CheckoutResultPage />);
    expect(screen.getByRole('heading').closest('.card').className).toContain('pending');
    expect(screen.queryByRole('link', { name: 'بازگشت به سبد و پرداخت مجدد' })).toBeNull();
});

test('مرحله فعال‌سازی دوره ظاهر ناموفق ندارد و وضعیت در حال فعال‌سازی نشان می‌دهد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('orderType=light_topup&topUpId=topup-1&status=success&refNum=mock-ref'));
    useCourseCheckoutResult.mockReturnValue({ phase: 'activating', paid: true, courses: [{ externalItemId: 'course-1', purchaseStatus: 'DeliveryPending' }] });
    render(<CheckoutResultPage />);
    expect(screen.getByRole('heading').closest('.card').className).not.toContain('failed');
    expect(screen.getByRole('heading').closest('.card').className).toContain('pending');
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    expect(screen.queryByText(/اگر مبلغ از حسابتان کسر شده/)).toBeNull();
    expect(screen.getByText('در حال بررسی و فعال‌سازی دوره‌ها…')).toBeTruthy();
});

test('خرید با ۱ قلم به صورت پیش‌فرض آکاردئون را باز نمایش می‌دهد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('cartId=cart-123&status=success'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [{ externalItemId: 'course-1', title: 'دوره جامع زیست‌شناسی', purchaseStatus: 'Completed' }],
        receipts: [{
            purchaseId: 'order-item-999',
            externalItemId: 'course-1',
            itemTitle: 'دوره جامع زیست‌شناسی',
            baseAmountInNoor: 1500,
            finalAmountInNoor: 1200,
            discountAmountInNoor: 300,
            deliveryStatus: 'Delivered'
        }]
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('دوره جامع زیست‌شناسی')).toBeTruthy();
    expect(screen.getByText('۱ مورد')).toBeTruthy();
    expect(screen.getAllByText(/۱٬۲۰۰ نور/).length).toBeGreaterThanOrEqual(1);
    // چون فقط ۱ قلم وجود دارد، جزئیات باید پیش‌فرض باز باشند
    expect(screen.getByText('شماره سفارش / شناسه خرید:')).toBeTruthy();
    expect(screen.getByText('order-item-999')).toBeTruthy();
});

test('خرید با چند قلم به صورت پیش‌فرض آکاردئون‌ها را بسته نگه می‌دارد و با کلیک باز و بسته می‌شود', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('cartId=cart-multi&status=success'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [
            { externalItemId: 'course-1', title: 'دوره فیزیک دوازدهم', purchaseStatus: 'Completed' },
            { externalItemId: 'course-2', title: 'دوره ریاضی تجربی', purchaseStatus: 'Completed' }
        ],
        receipts: [
            {
                purchaseId: 'pch-101',
                externalItemId: 'course-1',
                itemTitle: 'دوره فیزیک دوازدهم',
                finalAmountInNoor: 5000,
                deliveryStatus: 'Delivered'
            },
            {
                purchaseId: 'pch-102',
                externalItemId: 'course-2',
                itemTitle: 'دوره ریاضی تجربی',
                finalAmountInNoor: 7000,
                deliveryStatus: 'Delivered'
            }
        ]
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('۲ مورد')).toBeTruthy();
    expect(screen.getByText(/۱۲٬۰۰۰ نور/)).toBeTruthy();
    expect(screen.getByText('دوره فیزیک دوازدهم')).toBeTruthy();
    expect(screen.getByText('دوره ریاضی تجربی')).toBeTruthy();

    // برای بیش از ۱ قلم، جزئیات پیش‌فرض بسته هستند
    expect(screen.queryByText('pch-101')).toBeNull();
    expect(screen.queryByText('pch-102')).toBeNull();

    // کلیک روی قلم اول جهت باز کردن آکاردئون
    const firstItemHeader = screen.getByRole('button', { name: /دوره فیزیک دوازدهم/ });
    fireEvent.click(firstItemHeader);

    // اکنون جزئیات قلم اول قابل مشاهده است
    expect(screen.getByText('pch-101')).toBeTruthy();
    expect(screen.queryByText('pch-102')).toBeNull();

    // کلیک مجدد برای بستن
    fireEvent.click(firstItemHeader);
    expect(screen.queryByText('pch-101')).toBeNull();
});

test('کارت درگاه و مشخصات پرداخت اطلاعات و وضعیت را مرتب نمایش می‌دهد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('cartId=cart-1&status=success&refNum=sep-ref-123456789&traceNo=sep-trace-987'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [{ externalItemId: 'c1', title: 'دوره آزمایشی', purchaseStatus: 'Completed' }],
        receipts: []
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('مشخصات پرداخت و تراکنش')).toBeTruthy();
    expect(screen.queryByText('رسید دیجیتال (RefNum):')).toBeNull();
    expect(screen.queryByText('sep-ref-123456789')).toBeNull();
    expect(screen.getByText('کد رهگیری بانک (TraceNo):')).toBeTruthy();
    expect(screen.getByText('sep-trace-987')).toBeTruthy();
    expect(screen.getByText('پرداخت الکترونیک سامان (سپ)')).toBeTruthy();
    expect(screen.getByText('خرید و فعال‌سازی تأیید شد')).toBeTruthy();
});

test('چیدمان جدید اقدام‌ها در خرید موفق: دکمه اصلی «مشاهده خریدهای من»، لینک‌های متنی و پشتیبانی در پایین کارت', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('cartId=cart-success&status=success'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [{ externalItemId: 'c1', title: 'دوره فیزیک', purchaseStatus: 'Completed' }],
        receipts: [{ purchaseId: 'pch-1', finalAmountInNoor: 1000 }]
    });
    render(<CheckoutResultPage />);

    // دکمه اصلی (Primary CTA)
    const primaryBtn = screen.getByRole('link', { name: 'مشاهده خریدهای من' });
    expect(primaryBtn.getAttribute('href')).toBe('/profile/purchases');
    expect(primaryBtn.className).toContain('primaryButton');

    // لینک‌های متنی ساده بدون کادر
    const ordersLink = screen.getByRole('link', { name: 'سفارش‌های من' });
    expect(ordersLink.getAttribute('href')).toBe('/profile/orders');
    expect(ordersLink.className).toContain('textLink');

    const walletLink = screen.getByRole('link', { name: 'کیف نور' });
    expect(walletLink.getAttribute('href')).toBe('/profile/wallet');
    expect(walletLink.className).toContain('textLink');

    // لینک راهنمای پشتیبانی در انتهای کارت
    const supportLink = screen.getByRole('link', { name: 'با پشتیبانی تماس بگیرید' });
    expect(supportLink.getAttribute('href')).toBe('/contact');
    expect(screen.getByText(/در صورت نیاز به راهنمایی/)).toBeTruthy();

    // سرتیتر لیست اقلام بدون کادر
    expect(screen.getByText('اقلام سفارش')).toBeTruthy();
    expect(screen.getByText('۱ مورد')).toBeTruthy();
});

test('چیدمان جدید اقدام‌ها در خرید ناموفق یا در حال استعلام: دکمه اصلی «کیف نور و حساب کاربری» همراه با لینک مشاهده خریدها', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('cartId=cart-fail&status=failed'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'incomplete',
        paid: false,
        courses: [{ externalItemId: 'c1', title: 'دوره شیمی', purchaseStatus: 'PurchaseIncomplete' }],
        receipts: []
    });
    render(<CheckoutResultPage />);

    // دکمه اصلی در حالت ناموفق/استعلام: کیف نور و حساب کاربری
    const primaryBtn = screen.getByRole('link', { name: 'کیف نور و حساب کاربری' });
    expect(primaryBtn.getAttribute('href')).toBe('/profile/wallet');
    expect(primaryBtn.className).toContain('primaryButton');

    // لینک متنی مشاهده خریدهای من
    const coursesLink = screen.getByRole('link', { name: 'مشاهده خریدهای من' });
    expect(coursesLink.getAttribute('href')).toBe('/profile/purchases');
    expect(coursesLink.className).toContain('textLink');

    // لینک پشتیبانی
    expect(screen.getByRole('link', { name: 'با پشتیبانی تماس بگیرید' }).getAttribute('href')).toBe('/contact');
});

test('شناسه پرداخت (topUpId) و کد رهگیری بانک (TraceNo) با کنترل سرریز نمایش داده می‌شوند و RefNum نمایش داده نمی‌شود', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('orderType=light_topup&topUpId=fc685d22-c98b-4ca8-af0a-9302702277fd&status=success&refNum=mock.very-long-ref&traceNo=038039024576'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'standalone',
        paid: true,
        courses: [],
        receipts: []
    });
    render(<CheckoutResultPage />);

    expect(screen.queryByText('رسید دیجیتال (RefNum):')).toBeNull();
    expect(screen.queryByText('mock.very-long-ref')).toBeNull();

    expect(screen.getByText('شناسه پرداخت:')).toBeTruthy();
    const topUpIdElem = screen.getByText('fc685d22-c98b-4ca8-af0a-9302702277fd');
    expect(topUpIdElem).toBeTruthy();
    expect(topUpIdElem.getAttribute('dir')).toBe('ltr');

    expect(screen.getByText('کد رهگیری بانک (TraceNo):')).toBeTruthy();
    const traceNoElem = screen.getByText('038039024576');
    expect(traceNoElem).toBeTruthy();
    expect(traceNoElem.getAttribute('dir')).toBe('ltr');
});

test('بازگشت از درگاه با status=success در صورت ارجاع به بررسی مالی، پیام چرخنده استعلام را نشان نمی‌دهد و وضعیت در صف بررسی مالی را نمایش می‌دهد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('cartId=cart-1&status=success&refNum=sep-ref-666&traceNo=sep-trace-666'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'financialReview',
        isUnderReview: true,
        reviewCaseId: 'case-financial-789',
        reviewReasonCode: 'VERIFY_UNKNOWN',
        paid: false,
        courses: [{ externalItemId: 'course-1', title: 'دوره جامع نورانی', purchaseStatus: 'NotPurchased' }],
        receipts: []
    });
    render(<CheckoutResultPage />);

    // پیام چرخنده و نوار پیشرفت استعلام نباید وجود داشته باشد
    expect(screen.queryByText(/در حال استعلام پرداخت و فعال‌سازی دوره/)).toBeNull();
    expect(screen.queryByText('در حال بررسی و فعال‌سازی دوره‌ها…')).toBeNull();

    // عنوان کارت و وضعیت بررسی مالی
    expect(screen.getByText('پرداخت در صف بررسی مالی قرار گرفت')).toBeTruthy();
    expect(screen.getAllByText(buildReviewNoticeText()).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('در انتظار بررسی مالی').length).toBeGreaterThanOrEqual(1);

    // نمایش کد پرونده و کدهای پیگیری
    expect(screen.getByText('کد پرونده رسیدگی مالی:')).toBeTruthy();
    expect(screen.getByText('case-financial-789')).toBeTruthy();
    expect(screen.getByText('sep-trace-666')).toBeTruthy();
    expect(screen.queryByText('sep-ref-666')).toBeNull();

    // کارت نباید دارای کلاس failed باشد
    expect(screen.getByRole('heading').closest('.card').className).not.toContain('failed');
    // عدم وجود پیام قفل‌کننده و وجود هر دو دکمه
    expect(screen.queryByText(/نیازی به پرداخت/)).toBeNull();
    expect(screen.getByRole('link', { name: 'بازگشت به سبد و پرداخت مجدد' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'کیف نور و حساب کاربری' })).toBeTruthy();
});

test('برای خرید فصلی، عنوان به شکل «عنوان دوره (فصل مثلا 1)» در اقلام رسید نمایش داده می‌شود', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('source=noor&cartId=cart-chapter-1'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [
            {
                externalItemId: 'ch-int-1',
                title: 'دوره هفت آسمان (فصل 1)',
                purchaseStatus: 'Completed',
                itemType: 'CourseChapter',
                parentExternalId: 'course-doc-1'
            }
        ],
        receipts: [
            {
                purchaseId: 'p-1',
                externalItemId: 'ch-int-1',
                itemTitle: 'دوره هفت آسمان (فصل 1)',
                finalAmountInNoor: 50,
                itemType: 'CourseChapter'
            }
        ]
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('دوره هفت آسمان (فصل 1)')).toBeTruthy();
});

test('برای خرید فصلی در صورت ارسال عنوان خام فصل از سرور، عنوان دوره از کش به فرمت پرانتز اضافه می‌شود', () => {
    localStorage.setItem('chapter_course_titles', JSON.stringify({
        'ch-int-2': {
            courseTitle: 'طرح الهی',
            chapterTitle: 'فصل 2',
            parentExternalId: 'course-doc-2'
        }
    }));
    useSearchParams.mockReturnValue(new URLSearchParams('source=noor&cartId=cart-chapter-2'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [
            {
                externalItemId: 'ch-int-2',
                title: 'فصل 2',
                purchaseStatus: 'Completed',
                itemType: 'CourseChapter',
                parentExternalId: 'course-doc-2'
            }
        ],
        receipts: []
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('طرح الهی (فصل 2)')).toBeTruthy();
});

test('بازگشت از درگاه با status=financial_review صریح مستقیماً کارت بررسی مالی و دکمه‌های پرداخت مجدد را نمایش می‌دهد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('orderType=light_topup&topUpId=topup-fr&status=financial_review&refNum=sep-ref-777'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'financialReview',
        isUnderReview: true,
        paid: false,
        courses: [],
        receipts: []
    });
    render(<CheckoutResultPage />);

    expect(screen.queryByText(/در حال استعلام پرداخت و فعال‌سازی دوره/)).toBeNull();
    expect(screen.getByText('پرداخت در صف بررسی مالی قرار گرفت')).toBeTruthy();
    expect(screen.getAllByText(buildReviewNoticeText()).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('در انتظار بررسی مالی')).toBeTruthy();
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    expect(screen.queryByText(/نیازی به پرداخت/)).toBeNull();
    expect(screen.getByRole('link', { name: 'بازگشت به سبد و پرداخت مجدد' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'کیف نور و حساب کاربری' })).toBeTruthy();
});

test('برای خرید فصلی، عنوان به شکل «عنوان دوره (فصل مثلا 1)» در اقلام رسید نمایش داده می‌شود', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('source=noor&cartId=cart-chapter-1'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [
            {
                externalItemId: 'ch-int-1',
                title: 'دوره هفت آسمان (فصل 1)',
                purchaseStatus: 'Completed',
                itemType: 'CourseChapter',
                parentExternalId: 'course-doc-1'
            }
        ],
        receipts: [
            {
                purchaseId: 'p-1',
                externalItemId: 'ch-int-1',
                itemTitle: 'دوره هفت آسمان (فصل 1)',
                finalAmountInNoor: 50,
                itemType: 'CourseChapter'
            }
        ]
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('دوره هفت آسمان (فصل 1)')).toBeTruthy();
});

test('برای خرید فصلی در صورت ارسال عنوان خام فصل از سرور، عنوان دوره از کش به فرمت پرانتز اضافه می‌شود', () => {
    localStorage.setItem('chapter_course_titles', JSON.stringify({
        'ch-int-2': {
            courseTitle: 'طرح الهی',
            chapterTitle: 'فصل 2',
            parentExternalId: 'course-doc-2'
        }
    }));
    useSearchParams.mockReturnValue(new URLSearchParams('source=noor&cartId=cart-chapter-2'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [
            {
                externalItemId: 'ch-int-2',
                title: 'فصل 2',
                purchaseStatus: 'Completed',
                itemType: 'CourseChapter',
                parentExternalId: 'course-doc-2'
            }
        ],
        receipts: []
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('طرح الهی (فصل 2)')).toBeTruthy();
});

test('بازگشت از درگاه با status=pending_sync پیام در حال بررسی و همگام‌سازی پرداخت بدون اسپینر نمایش می‌دهد', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('orderType=light_topup&topUpId=topup-ps&status=pending_sync&refNum=sep-ref-888'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'pendingSync',
        isUnderReview: false,
        paid: false,
        courses: [],
        receipts: []
    });
    render(<CheckoutResultPage />);

    expect(screen.queryByText(/در حال استعلام پرداخت و فعال‌سازی دوره/)).toBeNull();
    expect(screen.getByText('پرداخت در حال بررسی و همگام‌سازی است')).toBeTruthy();
    expect(screen.getAllByText(buildReviewNoticeText()).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/بدون نیاز به پرداخت مجدد/)).toBeNull();
    expect(screen.queryByText(/نیازی به پرداخت/)).toBeNull();
    expect(screen.getByText('در حال همگام‌سازی')).toBeTruthy();
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    expect(screen.getByRole('link', { name: 'بازگشت به سبد و پرداخت مجدد' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'کیف نور و حساب کاربری' })).toBeTruthy();
});

test('برای خرید فصلی، عنوان به شکل «عنوان دوره (فصل مثلا 1)» در اقلام رسید نمایش داده می‌شود', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('source=noor&cartId=cart-chapter-1'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [
            {
                externalItemId: 'ch-int-1',
                title: 'دوره هفت آسمان (فصل 1)',
                purchaseStatus: 'Completed',
                itemType: 'CourseChapter',
                parentExternalId: 'course-doc-1'
            }
        ],
        receipts: [
            {
                purchaseId: 'p-1',
                externalItemId: 'ch-int-1',
                itemTitle: 'دوره هفت آسمان (فصل 1)',
                finalAmountInNoor: 50,
                itemType: 'CourseChapter'
            }
        ]
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('دوره هفت آسمان (فصل 1)')).toBeTruthy();
});

test('برای خرید فصلی در صورت ارسال عنوان خام فصل از سرور، عنوان دوره از کش به فرمت پرانتز اضافه می‌شود', () => {
    localStorage.setItem('chapter_course_titles', JSON.stringify({
        'ch-int-2': {
            courseTitle: 'طرح الهی',
            chapterTitle: 'فصل 2',
            parentExternalId: 'course-doc-2'
        }
    }));
    useSearchParams.mockReturnValue(new URLSearchParams('source=noor&cartId=cart-chapter-2'));
    useCourseCheckoutResult.mockReturnValue({
        phase: 'completed',
        paid: true,
        courses: [
            {
                externalItemId: 'ch-int-2',
                title: 'فصل 2',
                purchaseStatus: 'Completed',
                itemType: 'CourseChapter',
                parentExternalId: 'course-doc-2'
            }
        ],
        receipts: []
    });
    render(<CheckoutResultPage />);

    expect(screen.getByText('طرح الهی (فصل 2)')).toBeTruthy();
});

describe('متن نتیجهٔ خرید بر اساس نوع اقلام سفارش', () => {
    const cartParams = 'cartId=cart-kind&status=success';
    const product = { externalItemId: 'p-1', title: 'کتاب', itemType: 'Product', purchaseStatus: 'Completed' };
    const course = { externalItemId: 'c-1', title: 'دوره', itemType: 'Course', purchaseStatus: 'Completed' };

    test('سفارش فقط‌کالا پیام دوره‌ای نمی‌بیند و دکمه اصلی سفارش‌های من را نمایش می‌دهد', () => {
        useSearchParams.mockReturnValue(new URLSearchParams(cartParams));
        useCourseCheckoutResult.mockReturnValue({ phase: 'completed', paid: true, courses: [product], receipts: [] });
        render(<CheckoutResultPage />);
        expect(screen.getByText('خرید شما با موفقیت ثبت شد')).toBeTruthy();
        expect(screen.queryByText('خرید موفق؛ دوره‌ها فعال شدند')).toBeNull();
        expect(screen.queryByText('دوره را از بخش «دوره‌های من» مشاهده کنید.')).toBeNull();
        expect(screen.queryByText(/دسترسی همه دوره‌ها/)).toBeNull();
        expect(screen.queryByRole('link', { name: 'مشاهده خریدهای من' })).toBeNull();
        expect(screen.queryByRole('link', { name: 'مشاهده دوره‌های من' })).toBeNull();

        const ordersBtn = screen.getByRole('link', { name: 'سفارش‌های من' });
        expect(ordersBtn.getAttribute('href')).toBe('/profile/orders');
        expect(ordersBtn.className).toContain('primaryButton');
    });

    test('سفارش فقط‌دوره متن فعلی را نگه می‌دارد و دکمه اصلی مشاهده خریدهای من است', () => {
        useSearchParams.mockReturnValue(new URLSearchParams(cartParams));
        useCourseCheckoutResult.mockReturnValue({ phase: 'completed', paid: true, courses: [course], receipts: [] });
        render(<CheckoutResultPage />);
        expect(screen.getByText('خرید موفق؛ دوره‌ها فعال شدند')).toBeTruthy();
        expect(screen.getByText('دوره را از بخش «دوره‌های من» مشاهده کنید.')).toBeTruthy();

        const purchasesBtn = screen.getByRole('link', { name: 'مشاهده خریدهای من' });
        expect(purchasesBtn.getAttribute('href')).toBe('/profile/purchases');
        expect(purchasesBtn.className).toContain('primaryButton');
    });

    test('سفارش مختلط متن کلی می‌گیرد و دکمه مشاهده خریدهای من را نمایش می‌دهد', () => {
        useSearchParams.mockReturnValue(new URLSearchParams(cartParams));
        useCourseCheckoutResult.mockReturnValue({ phase: 'completed', paid: true, courses: [course, product], receipts: [] });
        render(<CheckoutResultPage />);
        expect(screen.getByText('خرید شما با موفقیت ثبت شد')).toBeTruthy();
        expect(screen.queryByText('خرید موفق؛ دوره‌ها فعال شدند')).toBeNull();

        const purchasesBtn = screen.getByRole('link', { name: 'مشاهده خریدهای من' });
        expect(purchasesBtn.getAttribute('href')).toBe('/profile/purchases');
        expect(purchasesBtn.className).toContain('primaryButton');
    });
});

test('وضعیت نامطمئن پس از تأیید بانک (order_verification_pending): بدون موفقیت، بدون دکمه پرداخت مجدد، با حفظ شناسه سفارش و کد پیگیری', () => {
    useSearchParams.mockReturnValue(new URLSearchParams('status=order_verification_pending&orderId=order-doc-42&traceNo=bank-trace-42&message=' + encodeURIComponent('پرداخت شما تأیید شده است، اما تکمیل سفارش نیازمند بررسی است. لطفاً مجدداً پرداخت نکنید.')));
    useCourseCheckoutResult.mockReturnValue({ phase: 'idle', paid: false, courses: [], receipts: [] });
    render(<CheckoutResultPage />);

    expect(screen.getByText('پرداخت تأیید شده؛ نیازمند بررسی سفارش')).toBeTruthy();
    expect(screen.getAllByText(/پرداخت شما تأیید شده است، اما تکمیل سفارش نیازمند بررسی است\. لطفاً مجدداً پرداخت نکنید\./).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('order-doc-42')).toBeTruthy();
    expect(screen.getByText('bank-trace-42')).toBeTruthy();

    expect(screen.getByRole('heading').closest('.card').className).not.toContain('success');
    expect(screen.getByRole('heading').closest('.card').className).not.toContain('failed');
    expect(screen.queryByText('پرداخت با موفقیت انجام شد')).toBeNull();
    expect(screen.queryByText('تراکنش پرداخت ناموفق بود')).toBeNull();
    expect(screen.queryByRole('link', { name: /پرداخت مجدد/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /سبد خرید/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'سفارش‌های من' }).getAttribute('href')).toBe('/profile/orders');
});
