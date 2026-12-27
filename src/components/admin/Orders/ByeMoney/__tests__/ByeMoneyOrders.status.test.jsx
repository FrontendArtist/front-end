import React from 'react';
import { render, screen, within, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import ByeMoneyOrders from '../ByeMoneyOrders';
import { PermissionsProvider } from '@/context/PermissionsContext';

jest.mock('next/navigation', () => ({
    useSearchParams: () => new URLSearchParams('tab=all'),
}));

jest.mock('../../OrderDrawer/OrderDrawer', () => function MockDrawer() {
    return null;
});

function renderOrders(orders, { shippingOrigins = [] } = {}) {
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
                initialKey="all|||"
                shippingOrigins={shippingOrigins}
            />
        </PermissionsProvider>,
    );
}

describe('ستون‌های پرداخت و ارسال/اقدام با نمایش نقطه‌رنگی و افقی', () => {
    test('نمایش گروه پرداخت مشترک حتی هنگام فیلتر شدن سایر سفارش‌ها', () => {
        renderOrders([{
            orderId: 'cart:11111111-1111-1111-1111-111111111111',
            orderNumber: '11111111',
            source: 'byemoney',
            financialStatus: 'Paid',
            deliveryStatus: 'Pending',
            totalPrice: 100,
            sharedCheckout: { id: 'batch-1', orderCount: 3, totalInNoor: 500 },
            shippingOriginLabel: 'تبریز',
            createdAt: '2026-12-01T10:00:00Z',
        }]);
        expect(screen.getByText(/پرداخت مشترک/)).toHaveTextContent('۳ سفارش (۱ مورد در این فهرست)');
        expect(screen.getByText('مبلغ کل خرید')).toBeInTheDocument();
        expect(screen.getByText('۵۰۰', { exact: false })).toHaveTextContent('۵۰۰ نور');
        expect(screen.getByRole('cell', { name: 'تبریز' })).toBeInTheDocument();
        expect(screen.getByTestId('payment-status-cell')).toHaveTextContent('پرداخت‌شده');
    });

    test('سفارش‌های یک پرداخت در یک گروه جدول و سفارش مستقل خارج از آن قرار می‌گیرند', () => {
        const sharedCheckout = { id: 'batch-1', orderCount: 2, totalInNoor: 300 };
        const makeOrder = (number, batch) => ({
            orderId: `cart:${number}`,
            orderNumber: number,
            source: 'byemoney',
            financialStatus: 'Paid',
            deliveryStatus: 'Pending',
            totalPrice: 100,
            sharedCheckout: batch,
        });

        renderOrders([
            makeOrder('11111111', sharedCheckout),
            makeOrder('22222222', null),
            makeOrder('33333333', sharedCheckout),
        ]);

        const group = screen.getByRole('rowgroup', { name: 'سفارش‌های یک پرداخت مشترک' });
        expect(within(group).getAllByTestId('payment-status-cell')).toHaveLength(2);
        expect(within(group).getByText('#11111111')).toBeInTheDocument();
        expect(within(group).getByText('#33333333')).toBeInTheDocument();
        expect(within(group).queryByText('#22222222')).not.toBeInTheDocument();
        expect(screen.getByText('#22222222')).toBeInTheDocument();
    });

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
                shippingOriginLabel: 'مشهد',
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
        expect(headers).toEqual(['شماره', 'خریدار', 'پرداخت', 'مبدأ ارسال', 'ارسال / اقدام', 'مبلغ', 'تاریخ', '']);

        const rows = screen.getAllByRole('row').slice(1);
        expect(rows).toHaveLength(3);
        expect(within(rows[1]).getAllByRole('cell')[3]).toHaveTextContent('مشهد');
        expect(within(rows[2]).getAllByRole('cell')[3]).toHaveTextContent('—');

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
        expect(within(rows[2]).getAllByRole('cell')[4]).toHaveTextContent('—');
    });

    test('فهرست مبدأهای ارسال در فیلتر جستجو نمایش داده می‌شود', () => {
        renderOrders([], {
            shippingOrigins: [
                { originId: 'ramsar', displayName: 'رامسر' },
                { originId: 'tabriz', displayName: 'تبریز' },
            ],
        });

        const trigger = screen.getByRole('button', { name: 'فیلتر مبدأ ارسال' });
        fireEvent.click(trigger);
        const listbox = screen.getByRole('listbox', { name: 'فیلتر مبدأ ارسال' });
        expect(within(listbox).getByRole('option', { name: 'همهٔ مبدأها' })).toHaveAttribute('aria-selected', 'true');
        expect(within(listbox).getByRole('option', { name: 'رامسر' })).toBeInTheDocument();
        expect(within(listbox).getByRole('option', { name: 'تبریز' })).toBeInTheDocument();
    });
});
