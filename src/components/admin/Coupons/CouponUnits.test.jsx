import { render } from '@testing-library/react';
import CouponForm from './CouponForm';
import CouponsTable from './CouponsTable';

jest.mock('next/navigation', () => ({ useRouter: () => ({}) }));
jest.mock('@/lib/client/admin/couponsClient', () => ({}));

test.each(['fixed', 'percentage'])('shows Noor for monetary inputs in the %s form', (discountType) => {
    const { container } = render(<CouponForm initialData={{ discountType }} />);
    expect(container.textContent).not.toContain('تومان');
    expect(container.textContent).toContain('حداقل مبلغ سفارش (نور)');
    expect(container.textContent).toContain('مبلغ ثابت (نور)');
    expect(container.textContent).toContain(discountType === 'fixed' ? 'مبلغ به نور' : 'سقف تخفیف (نور)');
});

test('shows Noor for fixed discounts, minimums and percentage caps', () => {
    const coupons = [
        { id: 1, documentId: 'a', code: 'ABC', discountType: 'fixed', discountValue: 20, minOrderAmount: 50 },
        { id: 2, documentId: 'b', code: 'DEF', discountType: 'percentage', discountValue: 10, maxDiscountAmount: 30 },
    ];
    const { container } = render(<CouponsTable initialCoupons={coupons} />);
    expect(container.textContent).not.toContain('تومان');
    for (const label of ['۲۰ نور', 'حداقل سفارش: ۵۰ نور', 'سقف: ۳۰ نور']) {
        expect(container.textContent).toContain(label);
    }
});
