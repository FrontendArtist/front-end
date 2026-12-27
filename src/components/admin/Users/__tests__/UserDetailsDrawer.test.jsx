import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import UserDetailsDrawer from '../UserDetailsDrawer';
import { fetchUserDetails } from '@/lib/client/admin/usersClient';
import { getAdminUserLedgerTransactions } from '@/lib/admin/adminUsersApi';

jest.mock('@/lib/client/admin/usersClient', () => ({
    fetchUserDetails: jest.fn(),
}));

jest.mock('@/lib/admin/adminUsersApi', () => ({
    getAdminUserLedgerTransactions: jest.fn(),
}));

const MOCK_USER = {
    id: 42,
    documentId: 'user-doc-42',
    firstName: 'سارا',
    lastName: 'محمدی',
    username: 'sara_m',
    email: 'sara@example.com',
    phoneNumber: '09121234567',
    role: 'authenticated',
    blocked: false,
    isMobileVerified: true,
    createdAt: '2025-05-01T10:00:00.000Z',
    courses: [{ id: 1, title: 'دوره فقه کاربردی' }],
    enrolledChapters: [],
    byeMoneyOrders: [],
    orders: [],
    comments: [],
    commentsTotal: 0,
};

describe('UserDetailsDrawer', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getAdminUserLedgerTransactions.mockResolvedValue({
            success: true,
            items: [],
            totalCount: 0,
        });
    });

    it('renders user info inside shared AdminDrawer and switches tabs', async () => {
        fetchUserDetails.mockResolvedValueOnce(MOCK_USER);

        render(<UserDetailsDrawer userId={42} onClose={jest.fn()} />);

        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByLabelText('در حال دریافت اطلاعات کاربر')).toHaveAttribute('aria-busy', 'true');

        await waitFor(() => {
            expect(screen.getByRole('heading', { level: 2, name: 'سارا محمدی' })).toBeInTheDocument();
        });

        expect(screen.getByText('پروفایل کاربر')).toBeInTheDocument();
        expect(screen.getByText('sara@example.com')).toBeInTheDocument();
        expect(screen.getByText('موبایل تأیید شده')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: /خریدها/ }));
        expect(screen.getByText('دوره فقه کاربردی')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: /نظرات/ }));
        expect(screen.getByText('این کاربر هیچ نظری ثبت نکرده است.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: /گردش نور/ }));
        await waitFor(() => {
            expect(getAdminUserLedgerTransactions).toHaveBeenCalledWith(
                expect.objectContaining({ userExternalId: 'user-doc-42', page: 1 })
            );
        });
    });

    it('shows error state and retries fetching user details', async () => {
        fetchUserDetails
            .mockRejectedValueOnce(new Error('خطای موقت شبکه'))
            .mockResolvedValueOnce(MOCK_USER);

        render(<UserDetailsDrawer userId={42} onClose={jest.fn()} />);

        await waitFor(() => {
            expect(screen.getByRole('alert')).toHaveTextContent('خطای موقت شبکه');
        });

        fireEvent.click(screen.getByRole('button', { name: 'تلاش مجدد' }));

        await waitFor(() => {
            expect(screen.getByRole('heading', { level: 2, name: 'سارا محمدی' })).toBeInTheDocument();
        });
        expect(fetchUserDetails).toHaveBeenCalledTimes(2);
    });

    it('deduplicates Draft/Published courses, counts activeEnrollmentsCount accurately, and badges unpublished courses', async () => {
        fetchUserDetails.mockResolvedValueOnce({
            ...MOCK_USER,
            courses: [
                { id: 10, documentId: 'doc-1', title: 'دوره پیش‌نویس', publishedAt: null },
                { id: 11, documentId: 'doc-1', title: 'دوره منتشرشده', publishedAt: '2026-10-01T00:00:00.000Z' },
                { id: 12, documentId: 'doc-draft-only', title: 'دوره فقط پیش‌نویس', publishedAt: null, isPublished: false },
            ],
            enrolledChapters: [{ id: 101, title: 'فصل اول', courseTitle: 'دوره دیگر' }],
        });

        render(<UserDetailsDrawer userId={42} onClose={jest.fn()} />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { level: 2, name: 'سارا محمدی' })).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('tab', { name: /خریدها/ }));
        // 2 unique logical courses + 1 chapter = 3 مورد
        expect(screen.getByText('۳ مورد')).toBeInTheDocument();
        expect(screen.getByText('دوره منتشرشده')).toBeInTheDocument();
        expect(screen.queryByText('دوره پیش‌نویس')).not.toBeInTheDocument();
        expect(screen.getByText('دوره فقط پیش‌نویس')).toBeInTheDocument();
        expect(screen.getByText('منتشرنشده')).toBeInTheDocument();
    });
});
