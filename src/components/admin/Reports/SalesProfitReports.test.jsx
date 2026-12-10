import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import SalesProfitReports from './SalesProfitReports';

jest.mock('@/context/PermissionsContext', () => ({
    usePermissions: () => ({
        isLoaded: true,
        hasPermission: () => true,
    }),
}));

const SUMMARY_RESPONSE = {
    orderCount: 2,
    completeOrderCount: 2,
    incompleteOrderCount: 0,
    netItemsSalesInNoor: 100,
    netItemsSalesInIrr: 1000000,
    totalCogsInIrr: 400000,
    itemsProfitBeforeGiftInIrr: 600000,
    contributionAfterGiftInIrr: 550000,
    netShippingRevenueInNoor: 10,
    packagingReceivedInNoor: 2,
    products: [
        {
            externalProductId: 'sku-quran-01',
            productTitle: 'قرآن نفیس طلاکوب',
            referenceRialPerNoorRates: [50000],
            netQuantity: 3,
            incompleteLineCount: 0,
            netSalesInNoor: 60,
            netSalesInIrr: 600000,
            cogsInIrr: 200000,
            profitBeforeGiftInIrr: 400000,
        },
        {
            externalProductId: 'sku-book-02',
            productTitle: 'کتاب معرفت نفس',
            netQuantity: 2,
            incompleteLineCount: 0,
            netSalesInNoor: 40,
            netSalesInIrr: 400000,
            cogsInIrr: 200000,
            profitBeforeGiftInIrr: 200000,
        },
    ],
};

const ORDERS_RESPONSE = {
    items: [
        {
            cartId: 'cart-order-1',
            purchasedAtUtc: '2026-12-01T10:00:00Z',
            itemCount: 2,
            totalNetQuantity: 3,
            referenceRialPerNoorRates: [50000],
            netItemsSalesInNoor: 100,
            totalCogsInIrr: 400000,
            netItemDiscountInNoor: 5,
            netCouponDiscountInNoor: 10,
            netGiftConsumedInNoor: 0,
            netShippingRevenueInNoor: 12,
            packagingAmountInNoor: 3,
            itemsProfitInNoor: 60,
            hasPhysicalShipmentWithZeroShippingRevenue: false,
            missingComponents: [],
        },
    ],
    totalCount: 1,
    summary: {
        physicalOrdersWithZeroShippingRevenueCount: 0,
    },
};

const LINES_RESPONSE = {
    items: [
        {
            purchaseId: 'p-1',
            cartId: 'cart-1',
            purchasedAtUtc: '2026-12-01T10:00:00Z',
            externalProductId: 'sku-quran-01',
            productTitle: 'قرآن نفیس طلاکوب',
            referenceRialPerNoor: 50000,
            quantity: 1,
            netQuantity: 1,
            netSalesInNoor: 20,
            netSalesInIrr: 200000,
            cogsInIrr: 70000,
            netGiftConsumedInNoor: 0,
            netGiftConsumedInIrr: 0,
            itemContributionAfterGiftInIrr: 130000,
            profitCompletenessStatus: 'CalculatedBeforeLogistics',
            missingComponents: [],
        },
    ],
    totalCount: 1,
};

describe('SalesProfitReports', () => {
    beforeEach(() => {
        global.fetch = jest.fn((url) => {
            const urlText = String(url);
            const payload = urlText.includes('sales-profit-summary')
                ? SUMMARY_RESPONSE
                : urlText.includes('physical-order-margins')
                    ? ORDERS_RESPONSE
                    : LINES_RESPONSE;
            return Promise.resolve({
                ok: true,
                status: 200,
                json: async () => payload,
            });
        });
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.resetAllMocks();
    });

    it('filters summary products client-side by ID and name, keeps page size outside on lines tab, and separates exact vs search queries', async () => {
        render(<SalesProfitReports />);

        await waitFor(() => {
            expect(screen.getByText('قرآن نفیس طلاکوب')).toBeInTheDocument();
            expect(screen.getByText('کتاب معرفت نفس')).toBeInTheDocument();
        });

        expect(screen.queryByRole('button', { name: 'تعداد در صفحه' })).not.toBeInTheDocument();

        const searchInput = screen.getByPlaceholderText('جستجو بر اساس شناسه یا نام کالا...');
        fireEvent.change(searchInput, { target: { value: 'معرفت' } });
        expect(screen.queryByText('قرآن نفیس طلاکوب')).not.toBeInTheDocument();
        expect(screen.getByText('کتاب معرفت نفس')).toBeInTheDocument();

        fireEvent.change(searchInput, { target: { value: 'sku-quran' } });
        expect(screen.getByText('قرآن نفیس طلاکوب')).toBeInTheDocument();
        expect(screen.queryByText('کتاب معرفت نفس')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'پاک‌کردن جستجو' }));
        expect(screen.getByText('کتاب معرفت نفس')).toBeInTheDocument();

        fireEvent.click(screen.getByText('قرآن نفیس طلاکوب'));

        await waitFor(() => {
            const linesCall = global.fetch.mock.calls.find(([url]) =>
                String(url).includes('/api/admin/reports/product-sales-lines'),
            );
            expect(linesCall).toBeDefined();
            const parsedUrl = new URL(linesCall[0], 'http://localhost');
            expect(parsedUrl.searchParams.get('ExternalProductId')).toBe('sku-quran-01');
            expect(parsedUrl.searchParams.get('Search')).toBeNull();
        });

        expect(screen.getByRole('button', { name: 'تعداد در صفحه' })).toBeInTheDocument();

        const linesSearchInput = screen.getByPlaceholderText('جستجو بر اساس شناسه یا نام کالا...');
        fireEvent.change(linesSearchInput, { target: { value: 'کتاب' } });
        fireEvent.submit(linesSearchInput.closest('form'));

        await waitFor(() => {
            const searchCall = global.fetch.mock.calls
                .filter(([url]) => String(url).includes('/api/admin/reports/product-sales-lines'))
                .at(-1);
            const parsedUrl = new URL(searchCall[0], 'http://localhost');
            expect(parsedUrl.searchParams.get('Search')).toBe('کتاب');
            expect(parsedUrl.searchParams.get('ExternalProductId')).toBeNull();
        });
    });

    it('shows the Shamsi range and clears the product drill-down when returning to the summary', async () => {
        render(<SalesProfitReports />);

        await waitFor(() => {
            expect(screen.getByText('قرآن نفیس طلاکوب')).toBeInTheDocument();
        });

        expect(screen.getByRole('button', { name: 'از تاریخ' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'تا تاریخ' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'این ماه' })).not.toBeInTheDocument();
        expect(document.querySelectorAll('input[type="date"]')).toHaveLength(0);

        fireEvent.click(screen.getByText('قرآن نفیس طلاکوب'));
        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'تعداد در صفحه' })).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('tab', { name: 'نمای کلی' }));
        await waitFor(() => {
            expect(screen.getByText('کتاب معرفت نفس')).toBeInTheDocument();
        });
        expect(screen.getByPlaceholderText('جستجو بر اساس شناسه یا نام کالا...')).toHaveValue('');
    });

    it('renders order rate as a separate column across tabs and places gross profit last on the orders tab', async () => {
        render(<SalesProfitReports />);

        await waitFor(() => {
            expect(screen.getByText('قرآن نفیس طلاکوب')).toBeInTheDocument();
        });

        const summaryHeaders = screen.getAllByRole('columnheader').map((th) => th.textContent.trim());
        expect(summaryHeaders).toEqual([
            'کالا',
            'نرخ سفارش (ریال)',
            'تعداد',
            'جمع فروش (نور)',
            'بهای خرید (تومان)',
            'تخفیف کالا (نور)',
            'سود ناخالص کالا (نور)',
        ]);
        expect(screen.queryByText(/نرخ سفارش:/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: 'سود سفارش‌ها' }));
        await waitFor(() => {
            expect(screen.getByText('CART-ORD')).toBeInTheDocument();
        });

        const orderHeaders = screen.getAllByRole('columnheader').map((th) => th.textContent.trim());
        expect(orderHeaders).toEqual([
            'سفارش',
            'نرخ نور (ریال)',
            'جمع فروش (نور)',
            'بهای خرید (تومان)',
            'تخفیف کالا (نور)',
            'کوپن (نور)',
            'هدیه (نور)',
            'ارسال (نور)',
            'بسته‌بندی (نور)',
            'سود ناخالص کالا (نور)',
        ]);
        expect(orderHeaders.at(-1)).toBe('سود ناخالص کالا (نور)');

        const orderCells = screen.getAllByRole('row')[1].querySelectorAll('td');
        expect(orderCells).toHaveLength(orderHeaders.length);
        expect(orderCells[0]).toHaveTextContent('۲ قلم کالا');
        expect(orderCells[0]).toHaveTextContent('جمع ۳ عدد');
        expect(orderCells[1].textContent).toBe('۵۰٬۰۰۰');
        expect(orderCells[orderCells.length - 1].textContent).toBe('۶۰');

        fireEvent.click(screen.getByRole('tab', { name: 'جزئیات کالاها' }));
        await waitFor(() => {
            expect(screen.getByText('قرآن نفیس طلاکوب')).toBeInTheDocument();
        });

        const lineHeaders = screen.getAllByRole('columnheader').map((th) => th.textContent.trim());
        expect(lineHeaders).toEqual([
            '#',
            'کالا / سفارش',
            'نرخ نور (ریال)',
            'تعداد',
            'جمع فروش (نور)',
            'بهای خرید (تومان)',
            'تخفیف کالا (نور)',
            'سود ناخالص کالا (نور)',
        ]);
        const lineCells = screen.getAllByRole('row')[1].querySelectorAll('td');
        expect(lineCells).toHaveLength(lineHeaders.length);
        expect(lineCells[2].textContent).toBe('۵۰٬۰۰۰');
    });

    it('warns about excluded orders and keeps a missing coupon as a dash', async () => {
        global.fetch = jest.fn(() => Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
                ...SUMMARY_RESPONSE,
                incompleteOrderCount: 2,
                excludedOrdersNetSalesInNoor: 25,
                totalCouponDiscountInNoor: null,
                totalItemDiscountInNoor: null,
                netItemsSalesInNoor: null,
                itemsProfitInNoor: null,
            }),
        }));

        render(<SalesProfitReports />);

        const warning = await screen.findByRole('status', { name: 'سفارش‌های خارج از جمع' });
        expect(warning).toHaveTextContent('۲ سفارش');
        expect(warning).toHaveTextContent('۲۵');
        expect(warning).toHaveTextContent('جدول کالا');

        const couponCard = screen.getByText('تخفیف کوپن').parentElement;
        expect(couponCard).toHaveTextContent('—');
        expect(couponCard).not.toHaveTextContent('۰');
        expect(screen.getByText('سود ناخالص کالا').parentElement).toHaveTextContent('بدون ارسال و بسته‌بندی');
    });
});
