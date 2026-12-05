import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import ByeMoneyOrders from '../ByeMoneyOrders';
import { PermissionsProvider } from '@/context/PermissionsContext';

jest.mock('next/navigation', () => ({
    useSearchParams: () => new URLSearchParams('tab=all'),
}));

jest.mock('../../OrderDrawer/OrderDrawer', () => function MockDrawer() {
    return null;
});

function renderOrders(orders) {
    return render(
        <PermissionsProvider initialPermissions={[]} isLoaded>
            <ByeMoneyOrders
                initialData={{
                    orders,
                    total: orders.length,
                    hasMore: false,
                    counts: { action: 0, all: orders.length, paid: 0, pending: 0, canceled: 0 },
                    restockIds: [],
                }}
                initialKey="all||"
            />
        </PermissionsProvider>,
    );
}

describe('ستون‌های پرداخت و ارسال/اقدام با نمایش نقطه‌رنگی و افقی', () => {
    test('تمام وضعیت‌ها با نقطهٔ رنگی و در کنار هم (بدون حذف) نمایش داده می‌شوند', () => {
        renderOrders([
            {
                orderId: 'cart:11111111-1111-1111-1111-111111111111',
                orderNumber: '11111111',
                financialStatus: 'RequiresReview',
                deliveryStatus: 'Pending',
                totalPrice: 470000,
                createdAt: '2026-12-01T10:00:00Z',
                buyerName: 'محمد عیدی',
                carrierReturnStatus: 'ClosedWithoutSettlement',
                carrierAlertStatus: 'None',
                closedParcelRefundStatus: 'NotRefunded',
            },
            {
                orderId: 'cart:22222222-2222-2222-2222-222222222222',
                orderNumber: '22222222',
                financialStatus: 'Paid',
                deliveryStatus: 'Pending',
                needsShipment: true,
                totalPrice: 245000,
                createdAt: '2026-12-02T10:00:00Z',
                buyerName: 'علی رضایی',
                carrierReturnStatus: 'PendingReview',
                carrierAlertStatus: 'PendingReview',
                closedParcelRefundStatus: 'None',
            },
            {
                orderId: 'cart:33333333-3333-3333-3333-333333333333',
                orderNumber: '33333333',
                financialStatus: 'AwaitingPayment',
                deliveryStatus: 'Pending',
                totalPrice: 120000,
                createdAt: '2026-12-03T10:00:00Z',
                buyerName: 'سارا',
                carrierReturnStatus: 'None',
                carrierAlertStatus: 'None',
                closedParcelRefundStatus: 'None',
            },
        ]);

        const headers = screen.getAllByRole('columnheader').map((h) => h.textContent.trim());
        expect(headers).toEqual(['شماره', 'خریدار', 'پرداخت', 'ارسال / اقدام', 'مبلغ', 'تاریخ', '']);

        const rows = screen.getAllByRole('row').slice(1);
        expect(rows).toHaveLength(3);

        // ردیف ۱: بررسی مالی + هر دو وضعیت برگشتی بدون تسویه و برگشت نور ثبت نشده
        expect(within(rows[0]).getByTestId('payment-status-cell')).toHaveTextContent('بررسی مالی');
        expect(within(rows[0]).getByTestId('carrier-return-row-badge')).toHaveTextContent('برگشتی — بدون تسویه');
        expect(within(rows[0]).getByTestId('closed-parcel-refund-row-badge')).toHaveTextContent('برگشت نور ثبت نشده');

        // ردیف ۲: پرداخت‌شده + هر سه وضعیت منتظر ارسال، برگشتی و هشدار پست
        expect(within(rows[1]).getByTestId('payment-status-cell')).toHaveTextContent('پرداخت‌شده');
        expect(within(rows[1]).getByText('منتظر ارسال')).toBeInTheDocument();
        expect(within(rows[1]).getByTestId('carrier-return-row-badge')).toHaveTextContent('برگشتی — نیاز به بررسی');
        expect(within(rows[1]).getByTestId('carrier-alert-row-badge')).toHaveTextContent('هشدار پست — نیاز به بررسی');

        // ردیف ۳: در انتظار پرداخت بدون وضعیت ارسال ← خط تیره
        expect(within(rows[2]).getByTestId('payment-status-cell')).toHaveTextContent('در انتظار');
        expect(within(rows[2]).getByText('—')).toBeInTheDocument();
    });
});
