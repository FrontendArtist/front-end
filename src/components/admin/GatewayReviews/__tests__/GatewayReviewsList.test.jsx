import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import GatewayReviewsList from '../GatewayReviewsList';
import * as clientApi from '@/lib/client/admin/gatewayReviewsClient';

jest.mock('@/lib/client/admin/gatewayReviewsClient', () => {
    const actual = jest.requireActual('@/lib/client/admin/gatewayReviewsClient');
    return {
        ...actual,
        fetchGatewayReviews: jest.fn(),
    };
});

describe('GatewayReviewsList Component', () => {
    const mockCases = [
        {
            caseId: 'CASE-001',
            clientReferenceCode: 'REF-001',
            topUpRequestId: 'topup-1',
            topUpStatus: 'Pending',
            reasonCode: 'NO_CALLBACK',
            status: 'open',
            openedAtUtc: '2026-10-04T08:00:00Z',
            deliveryStatus: 'delivered',
            deliveryError: null,
            history: [],
        },
        {
            caseId: 'CASE-002',
            clientReferenceCode: 'REF-002',
            topUpRequestId: 'topup-2',
            topUpStatus: 'Confirmed',
            reasonCode: 'VERIFY_UNKNOWN',
            status: 'resolved',
            openedAtUtc: '2026-10-04T09:00:00Z',
            deliveryStatus: 'failed',
            deliveryError: 'DELIVERY_TIMEOUT',
            history: [],
        },
    ];

    const initialData = {
        data: mockCases,
        pagination: { page: 1, pageSize: 25, total: 2 },
    };

    beforeEach(() => {
        jest.clearAllMocks();
        clientApi.fetchGatewayReviews.mockResolvedValue(initialData);
    });

    it('renders initial list and case details in table', () => {
        render(<GatewayReviewsList initialData={initialData} />);

        expect(screen.getByText('رسیدگی به پرداخت‌های سپ')).toBeInTheDocument();
        expect(screen.getByText('REF-001')).toBeInTheDocument();
        expect(screen.getByText('CASE-001')).toBeInTheDocument();
        expect(screen.getByText('REF-002')).toBeInTheDocument();
        expect(screen.getByText('CASE-002')).toBeInTheDocument();
        expect(screen.getByText('عدم دریافت کال‌بک از درگاه')).toBeInTheDocument();
        expect(screen.getByText('استعلام نامعلوم از درگاه')).toBeInTheDocument();
        expect(screen.getByText('DELIVERY_TIMEOUT')).toBeInTheDocument();
        expect(screen.queryByRole('columnheader', { name: 'وضعیت شارژ' })).not.toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'تاریخ ایجاد پرونده' })).toBeInTheDocument();
        const dateText = new Intl.DateTimeFormat('fa-IR', {
            year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Tehran',
        }).format(new Date(mockCases[0].openedAtUtc));
        expect(screen.getByText(`۱۱:۳۰ — ${dateText}`)).toHaveAttribute('dir', 'ltr');
    });

    it('submits a global reference search and restores active tab filters when cleared', async () => {
        render(<GatewayReviewsList initialData={initialData} />);
        const input = screen.getByPlaceholderText('جستجو با شناسه پرداخت');
        fireEvent.change(input, { target: { value: '001234567890' } });
        fireEvent.submit(input.closest('form'));
        await waitFor(() => expect(clientApi.fetchGatewayReviews).toHaveBeenCalledWith({
            page: 1,
            pageSize: 25,
            search: '001234567890',
        }));
        expect(screen.getByText('نتایج جستجو از میان کل پرونده‌ها نمایش داده می‌شوند.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'علت پرونده' })).toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: 'پاک‌کردن جستجو' }));
        await waitFor(() => expect(clientApi.fetchGatewayReviews).toHaveBeenLastCalledWith({
            page: 1,
            pageSize: 25,
            status: 'open',
            excludeReasonCode: 'NO_CALLBACK',
        }));
    });

    it('uses a single tab bar for action, resolved, and all views without a no-callback filter', async () => {
        render(<GatewayReviewsList initialData={initialData} />);

        expect(screen.getByRole('tab', { name: 'نیازمند اقدام' })).toHaveAttribute('aria-selected', 'true');
        expect(screen.queryByRole('tab', { name: /بدون کال‌بک/ })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: 'رسیدگی‌شده' }));
        await waitFor(() => {
            expect(clientApi.fetchGatewayReviews).toHaveBeenLastCalledWith({
                page: 1,
                pageSize: 25,
                status: 'resolved',
            });
        });

        fireEvent.click(screen.getByRole('tab', { name: 'همه' }));
        await waitFor(() => {
            expect(clientApi.fetchGatewayReviews).toHaveBeenLastCalledWith({
                page: 1,
                pageSize: 25,
                status: 'all',
            });
        });

        fireEvent.click(screen.getByRole('tab', { name: 'نیازمند اقدام' }));
        await waitFor(() => {
            expect(clientApi.fetchGatewayReviews).toHaveBeenLastCalledWith({
                page: 1,
                pageSize: 25,
                status: 'open',
                excludeReasonCode: 'NO_CALLBACK',
            });
        });
    });

    it('ترجمهٔ کد در عنوان آیکون نمایش داده می‌شود و متن ردیف را بلند نمی‌کند', () => {
        render(<GatewayReviewsList initialData={{
            ...initialData,
            data: [
                { ...mockCases[0], bankResultCode: '-2', bankResultStage: 'verify', bankResultDescription: 'تراکنش یافت نشد.' },
                { ...mockCases[1], bankResultCode: '0', bankResultDescription: 'موفق' },
            ],
        }} />);

        expect(screen.getByRole('columnheader', { name: 'نتیجهٔ درگاه' })).toBeInTheDocument();
        expect(screen.getByText('-2')).toHaveAttribute('dir', 'ltr');
        expect(screen.queryByText('استعلام تراکنش (Verify)')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'استعلام تراکنش (Verify)؛ تراکنش یافت نشد.' }))
            .toHaveAttribute('title', 'استعلام تراکنش (Verify)؛ تراکنش یافت نشد.');
        expect(screen.queryByText('تراکنش یافت نشد.')).not.toBeInTheDocument();
        expect(screen.getByText('0')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'موفق' })).toHaveAttribute('title', 'موفق');
        expect(clientApi.fetchGatewayReviews).not.toHaveBeenCalled();
    });

    it('کد ناشناخته بدون متن یا آیکون توضیح نمایش داده می‌شود', () => {
        render(<GatewayReviewsList initialData={{
            ...initialData,
            data: [
                { ...mockCases[0], bankResultCode: '999', bankResultDescription: null },
                { ...mockCases[1], bankResultCode: null, bankResultDescription: null },
            ],
        }} />);

        expect(screen.getByText('999')).toBeInTheDocument();
        expect(screen.queryByText('توضیح این کد موجود نیست.')).not.toBeInTheDocument();
        expect(screen.getByText('999').closest('td').querySelector('button')).toBeNull();
        expect(screen.getByText('REF-002').closest('tr').querySelectorAll('td')[3]).toHaveTextContent('—');
    });

    it('نمایش نتیجهٔ تأیید استثنایی در فهرست', () => {
        render(<GatewayReviewsList initialData={{
            ...initialData,
            data: [{ ...mockCases[1], outcomeCode: 'CONFIRMED_EXCEPTIONAL', outcomeDescription: 'تأیید استثنایی و شارژ نور' }],
        }} />);

        expect(screen.getByRole('columnheader', { name: 'نتیجهٔ رسیدگی' })).toBeInTheDocument();
        expect(screen.getByText('تأیید استثنایی و شارژ نور')).toBeInTheDocument();
    });

    it('filters by reason via AdminSelect including explicit NO_CALLBACK selection', async () => {
        render(<GatewayReviewsList initialData={initialData} />);

        fireEvent.click(screen.getByRole('button', { name: 'علت پرونده' }));
        fireEvent.click(screen.getByRole('option', { name: 'عدم دریافت کال‌بک (NO_CALLBACK)' }));

        await waitFor(() => {
            expect(clientApi.fetchGatewayReviews).toHaveBeenCalledWith({
                page: 1,
                pageSize: 25,
                status: 'open',
                reasonCode: 'NO_CALLBACK',
            });
        });

        fireEvent.click(screen.getByRole('button', { name: 'علت پرونده' }));
        fireEvent.click(screen.getByRole('option', { name: 'مغایرت بانکی (BANK_CONFLICT)' }));

        await waitFor(() => {
            expect(clientApi.fetchGatewayReviews).toHaveBeenLastCalledWith({
                page: 1,
                pageSize: 25,
                status: 'open',
                reasonCode: 'BANK_CONFLICT',
            });
        });
    });

    it('shows page size control and options based on filtered total', async () => {
        render(<GatewayReviewsList initialData={{
            data: mockCases,
            pagination: { page: 1, pageSize: 25, total: 10 },
        }} />);
        expect(screen.queryByLabelText('تعداد در صفحه:')).not.toBeInTheDocument();

        clientApi.fetchGatewayReviews.mockResolvedValueOnce({
            data: mockCases,
            pagination: { page: 1, pageSize: 25, total: 18 },
        });
        fireEvent.click(screen.getByRole('tab', { name: 'رسیدگی‌شده' }));
        await waitFor(() => expect(screen.getByLabelText('تعداد در صفحه:')).toBeInTheDocument());
        expect(Array.from(screen.getByLabelText('تعداد در صفحه:').options).map(o => o.value)).toEqual(['10', '25']);

        clientApi.fetchGatewayReviews.mockResolvedValueOnce({
            data: mockCases,
            pagination: { page: 1, pageSize: 25, total: 42 },
        });
        fireEvent.click(screen.getByRole('tab', { name: 'همه' }));
        await waitFor(() => {
            expect(Array.from(screen.getByLabelText('تعداد در صفحه:').options).map(o => o.value)).toEqual(['10', '25', '50']);
        });
    });

    it('displays formatted per-tab counts and refreshes them from API responses', async () => {
        render(<GatewayReviewsList initialData={{
            data: mockCases,
            pagination: { page: 1, pageSize: 25, total: 3 },
            counts: { action: 3, resolved: 12, all: 25 },
        }} />);

        expect(screen.getByRole('tab', { name: /نیازمند اقدام\s*۳/ })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: /رسیدگی‌شده\s*۱۲/ })).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: /همه\s*۲۵/ })).toBeInTheDocument();

        clientApi.fetchGatewayReviews.mockResolvedValueOnce({
            data: mockCases,
            pagination: { page: 1, pageSize: 25, total: 10 },
            counts: { action: 2, resolved: 13, all: 25 },
        });
        fireEvent.click(screen.getByRole('button', { name: 'به‌روزرسانی' }));
        await waitFor(() => {
            expect(screen.getByRole('tab', { name: /نیازمند اقدام\s*۲/ })).toBeInTheDocument();
            expect(screen.getByRole('tab', { name: /رسیدگی‌شده\s*۱۳/ })).toBeInTheDocument();
        });
    });

    it('truncates long caseId and puts full value in aria-label, with detail link in row', () => {
        const longCaseId = '0df2e95e-906e-4e9a-aa25-e03fe83edb07';
        render(<GatewayReviewsList initialData={{
            data: [{ ...mockCases[0], caseId: longCaseId }],
            pagination: { page: 1, pageSize: 25, total: 1 },
        }} />);

        const shortened = screen.getByText('0DF2E95E…');
        expect(shortened).toBeInTheDocument();
        expect(shortened).toHaveAttribute('aria-label', `شناسه کامل پرونده: ${longCaseId}`);
        expect(screen.getByRole('link', { name: 'رسیدگی و جزئیات پرونده REF-001' }))
            .toHaveAttribute('href', '/admin/gateway-reviews/REF-001');
    });
});
