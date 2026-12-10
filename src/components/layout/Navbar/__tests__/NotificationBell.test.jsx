import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import NotificationBell from '../NotificationBell';
import { normalizeNotification } from '@/store/useNotificationsStore';

const mockUseSession = jest.fn();
const mockUseOrderNotifications = jest.fn();

jest.mock('next-auth/react', () => ({
    useSession: () => mockUseSession(),
}));

jest.mock('@/hooks/useOrderNotifications', () => ({
    useOrderNotifications: () => mockUseOrderNotifications(),
}));

jest.mock('next/link', () => ({
    __esModule: true,
    default: ({ href, children, ...props }) => (
        <a href={href} {...props}>
            {children}
        </a>
    ),
}));

describe('NotificationBell and normalizeNotification', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockUseSession.mockReturnValue({ status: 'authenticated' });
    });

    test('normalizeNotification builds order detail fallback links for post-purchase types', () => {
        const cartRawId = 'cart:11111111-1111-1111-1111-111111111111';
        for (const type of ['shipped', 'delivered', 'canceled', 'refunded', 'order_status']) {
            const normalized = normalizeNotification({
                id: 1,
                attributes: {
                    type,
                    rawId: cartRawId,
                    title: 'عنوان',
                    notifMessage: 'متن',
                    isRead: false,
                },
            });
            expect(normalized.link).toBe(`/profile/orders/${cartRawId}`);
        }
    });

    test('NotificationBell renders shipped, delivered, canceled, and refunded notifications with order links', () => {
        const markAsRead = jest.fn();
        const notifications = [
            {
                id: 'n1',
                type: 'shipped',
                title: 'سفارش شما ارسال شد 📦',
                message: 'کد رهگیری پستی: 9876543210',
                link: '/profile/orders/cart:11111111-1111-1111-1111-111111111111',
                isRead: false,
            },
            {
                id: 'n2',
                type: 'delivered',
                title: 'سفارش شما تحویل داده شد ✅',
                message: 'مرسوله تحویل داده شد.',
                link: '/profile/orders/cart:11111111-1111-1111-1111-111111111111',
                isRead: false,
            },
            {
                id: 'n3',
                type: 'canceled',
                title: 'لغو سفارش شما ثبت شد',
                message: 'درخواست لغو ثبت شد.',
                link: '/profile/orders/cart:22222222-2222-2222-2222-222222222222',
                isRead: false,
            },
            {
                id: 'n4',
                type: 'refunded',
                title: 'بازگشت وجه سفارش انجام شد 💳',
                message: 'بازگشت وجه انجام شد.',
                link: '/profile/orders/cart:33333333-3333-3333-3333-333333333333',
                isRead: false,
            },
        ];

        mockUseOrderNotifications.mockReturnValue({
            notifications,
            unreadCount: notifications.length,
            markAsRead,
            markAllAsRead: jest.fn(),
        });

        render(<NotificationBell />);

        fireEvent.click(screen.getByRole('button', { name: 'اعلان‌ها' }));

        expect(screen.getByText('سفارش شما ارسال شد 📦')).toBeTruthy();
        expect(screen.getByText('کد رهگیری پستی: 9876543210')).toBeTruthy();
        expect(screen.getByText('سفارش شما تحویل داده شد ✅')).toBeTruthy();
        expect(screen.getByText('لغو سفارش شما ثبت شد')).toBeTruthy();
        expect(screen.getByText('بازگشت وجه سفارش انجام شد 💳')).toBeTruthy();

        const shippedLink = screen.getByText('سفارش شما ارسال شد 📦').closest('a');
        expect(shippedLink.getAttribute('href')).toBe(
            '/profile/orders/cart:11111111-1111-1111-1111-111111111111'
        );

        fireEvent.click(shippedLink);
        expect(markAsRead).toHaveBeenCalledWith('n1');
    });
});
