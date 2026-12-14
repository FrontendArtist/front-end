import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import UserDetailsDrawer from '../UserDetailsDrawer';
import { fetchUserDetails } from '@/lib/client/admin/usersClient';

jest.mock('@/lib/client/admin/usersClient', () => ({
    fetchUserDetails: jest.fn(),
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
    courses: [{ id: 1, title: 'دوره فقه کاربردی', price: 500000 }],
    orders: [],
    comments: [],
};

describe('UserDetailsDrawer', () => {
    beforeEach(() => {
        jest.clearAllMocks();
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
        expect(screen.getAllByText('sara@example.com').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('موبایل تأیید شده')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: /خریدها/ }));
        expect(screen.getByText('دوره فقه کاربردی')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: /نظرات/ }));
        expect(screen.getByText('این کاربر هیچ نظری ثبت نکرده است.')).toBeInTheDocument();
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
});
