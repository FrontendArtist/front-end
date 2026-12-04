import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import ByeMoneyOrders from '../ByeMoneyOrders';
import { PermissionsProvider } from '@/context/PermissionsContext';

jest.mock('next/navigation', () => ({
    useSearchParams: () => new URLSearchParams('tab=action'),
}));

jest.mock('../../OrderDrawer/OrderDrawer', () => function MockDrawer({ order, onClose }) {
    return (
        <div data-testid="mock-order-drawer">
            <span>{order.orderId}</span>
            <button type="button" onClick={onClose}>بستن</button>
        </div>
    );
});

const PREVIEW_TOKEN = 'a'.repeat(64);

const mockPreview = {
    previewToken: PREVIEW_TOKEN,
    orderCount: 2,
    totalRegularNetAmountInNoor: 300,
    totalGiftNetAmountInNoor: 50,
    totalNetAmountInNoor: 350,
    orders: {
        page: 1,
        pageSize: 20,
        totalCount: 1,
        items: [
            {
                orderId: 'cart:22222222-2222-2222-2222-222222222222',
                buyerName: 'رضا محمدی',
                buyerPhone: '09121112233',
                orderCreatedAtUtc: '2026-11-10T10:00:00Z',
                regularNetAmountInNoor: 300,
                giftNetAmountInNoor: 50,
                netAmountInNoor: 350,
            },
        ],
    },
};

const mockPeriods = {
    page: 1,
    pageSize: 100,
    totalCount: 1,
    items: [
        {
            periodId: '99999999-9999-9999-9999-999999999999',
            title: 'تسویه آبان',
            note: 'یادداشت آزمایشی',
            orderCount: 1,
            totalRegularNetAmountInNoor: 100,
            totalGiftNetAmountInNoor: 20,
            totalNetAmountInNoor: 120,
            closedAtUtc: '2026-11-05T12:00:00Z',
            closedByName: 'مدیر کل',
        },
    ],
};

const mockPeriodOrders = {
    page: 1,
    pageSize: 20,
    totalCount: 1,
    items: [
        {
            orderId: 'cart:33333333-3333-3333-3333-333333333333',
            buyerName: 'سارا احمدی',
            buyerPhone: '09123334455',
            orderCreatedAtUtc: '2026-11-01T08:00:00Z',
            regularNetAmountInNoor: 100,
            giftNetAmountInNoor: 20,
            netAmountInNoor: 120,
        },
    ],
};

const initialData = {
    orders: [
        {
            orderId: 'cart:11111111-1111-1111-1111-111111111111',
            orderNumber: '11111111',
            financialStatus: 'Paid',
            totalPrice: 200,
            refundedAmountInNoor: 0,
            createdAt: '2026-11-12T10:00:00Z',
            buyerName: 'علی رضایی',
            carrierReturnStatus: 'None',
            carrierAlertStatus: 'None',
        },
    ],
    total: 1,
    hasMore: false,
    counts: { action: 1, all: 1, paid: 1, pending: 0, canceled: 0 },
    restockIds: [],
};

function setupFetch({ closeStatus = 201 } = {}) {
    global.fetch = jest.fn(async (url, init) => {
        const s = String(url);
        if (s.includes('/api/admin/order-settlements/preview')) {
            return { ok: true, status: 200, json: async () => ({ success: true, data: mockPreview }) };
        }
        if (s.includes('/orders?')) {
            return { ok: true, status: 200, json: async () => ({ success: true, data: mockPeriodOrders }) };
        }
        if (s.includes('/api/admin/order-settlements') && init?.method === 'POST') {
            if (closeStatus === 409) {
                return { ok: false, status: 409, json: async () => ({ success: false, error: 'فهرست تغییر کرده است.' }) };
            }
            return {
                ok: true,
                status: 201,
                json: async () => ({
                    success: true,
                    data: { orderCount: 2, totalNetAmountInNoor: 350 },
                }),
            };
        }
        if (s.includes('/api/admin/order-settlements')) {
            return { ok: true, status: 200, json: async () => ({ success: true, data: mockPeriods }) };
        }
        return { ok: true, status: 200, json: async () => initialData };
    });
}

function renderOrders(permissions = ['Purchases.View', 'Purchases.Settle']) {
    return render(
        <PermissionsProvider initialPermissions={permissions} isLoaded>
            <ByeMoneyOrders initialData={initialData} initialKey="action||" />
        </PermissionsProvider>,
    );
}

describe('پنل تسویه و آرشیو کلاسیک در صفحه سفارش‌های بای‌مانی', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        setupFetch();
    });

    test('پنل تسویه به‌صورت پیش‌فرض بسته است و با کلیک باز می‌شود، بدون تفکیک عادی/هدیه در پنل بالا و با دکمه سفارش‌های قدیمی', async () => {
        renderOrders();

        const toggle = screen.getByRole('button', { name: /دوره مالی جاری/i });
        expect(toggle).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');

        await waitFor(() => expect(screen.getByText(/۳۵۰ نور/)).toBeInTheDocument());
        expect(screen.getByText(/۲ سفارش/)).toBeInTheDocument();

        // تفکیک نور عادی/هدیه نباید داخل پنل بالا نمایش داده شود
        expect(screen.queryByText(/نور عادی/)).not.toBeInTheDocument();
        expect(screen.queryByText(/نور هدیه/)).not.toBeInTheDocument();

        // دکمه سفارش‌های قدیمی کنار periodSwitch قرار دارد
        const legacyLink = screen.getByRole('link', { name: /سفارش‌های قدیمی/i });
        expect(legacyLink).toHaveAttribute('href', '/admin/orders/legacy');
    });

    test('مودال بستن دوره تفکیک عادی/هدیه را نشان می‌دهد، previewToken را ارسال می‌کند و 409 را مدیریت می‌کند', async () => {
        setupFetch({ closeStatus: 409 });
        renderOrders();

        fireEvent.click(screen.getByRole('button', { name: /دوره مالی جاری/i }));
        await waitFor(() => expect(screen.getByRole('button', { name: /بستن دوره و تسویه/i })).toBeEnabled());

        fireEvent.click(screen.getByRole('button', { name: /بستن دوره و تسویه/i }));

        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText(/نور عادی:/)).toBeInTheDocument();
        expect(within(dialog).getByText(/نور هدیه:/)).toBeInTheDocument();

        fireEvent.change(within(dialog).getByLabelText(/عنوان دورهٔ تسویه/i), { target: { value: 'تسویه تست' } });
        fireEvent.click(within(dialog).getByRole('button', { name: /تایید و بستن دوره مالی/i }));

        await waitFor(() => expect(screen.getByText('فهرست تغییر کرده است.')).toBeInTheDocument());

        const postCall = global.fetch.mock.calls.find((c) => String(c[0]).includes('/api/admin/order-settlements') && c[1]?.method === 'POST');
        expect(postCall).toBeTruthy();
        expect(JSON.parse(postCall[1].body)).toMatchObject({
            title: 'تسویه تست',
            previewToken: PREVIEW_TOKEN,
        });
    });

    test('مودال آرشیو دوره‌ها باز می‌شود، با انتخاب دوره بنر آرشیو نمایش داده می‌شود و کلیک روی ردیف OrderDrawer را باز می‌کند', async () => {
        renderOrders();

        fireEvent.click(screen.getByRole('button', { name: /دوره مالی جاری/i }));
        await waitFor(() => expect(screen.getByRole('button', { name: /آرشیو دوره‌ها/i })).toBeInTheDocument());

        fireEvent.click(screen.getByRole('button', { name: /آرشیو دوره‌ها/i }));
        await waitFor(() => expect(screen.getByText('تسویه آبان')).toBeInTheDocument());
        expect(screen.getByText(/نور عادی: ۱۰۰ نور/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /مشاهده سفارش‌های این پوشه/i }));

        await waitFor(() => expect(screen.getByText(/در حال مشاهده پوشه آرشیو: تسویه آبان/)).toBeInTheDocument());
        await waitFor(() => expect(screen.getByText('سارا احمدی')).toBeInTheDocument());

        fireEvent.click(screen.getByText('سارا احمدی'));
        expect(screen.getByTestId('mock-order-drawer')).toHaveTextContent('cart:33333333-3333-3333-3333-333333333333');
    });
});
