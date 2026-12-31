import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProductsTable from '@/components/admin/Products/ProductsTable';
import ArticlesTable from '@/components/admin/Articles/ArticlesTable';
import CoursesTable from '@/components/admin/Courses/CoursesTable';
import CommentsManager from '@/components/admin/Comments/CommentsManager';
import MessagesTable from '@/components/admin/Messages/MessagesTable';
import CouponsTable from '@/components/admin/Coupons/CouponsTable';
import UsersTable from '@/components/admin/Users/UsersTable';
import { PermissionsProvider } from '@/context/PermissionsContext';

jest.mock('next/navigation', () => ({
    useRouter: () => ({ refresh: jest.fn() }),
}));

jest.mock('@/lib/client/admin/productsClient', () => ({
    fetchAdminProducts: jest.fn(),
    toggleProductStatus: jest.fn(),
    deleteProduct: jest.fn(),
}));

jest.mock('@/lib/client/admin/articlesClient', () => ({
    fetchAdminArticles: jest.fn(),
    updateArticle: jest.fn(),
    deleteArticle: jest.fn(),
}));

jest.mock('@/lib/client/admin/coursesClient', () => ({
    fetchAdminCourses: jest.fn(),
    updateCourse: jest.fn(),
    deleteCourse: jest.fn(),
}));

jest.mock('@/lib/client/admin/commentsClient', () => ({
    fetchAdminComments: jest.fn(),
    updateCommentStatus: jest.fn(),
    deleteComment: jest.fn(),
    replyToComment: jest.fn(),
}));

jest.mock('@/lib/client/admin/messagesClient', () => ({
    fetchAdminMessages: jest.fn(),
    updateMessage: jest.fn(),
    deleteMessage: jest.fn(),
}));

jest.mock('@/lib/client/admin/couponsClient', () => ({
    fetchAdminCoupons: jest.fn(),
    toggleCouponStatus: jest.fn(),
    deleteCoupon: jest.fn(),
}));

jest.mock('@/lib/client/admin/usersClient', () => ({
    fetchAdminUsers: jest.fn(),
}));

jest.mock('@/lib/admin/adminByeMoneyClient', () => ({
    getAdminBatchBalances: jest.fn().mockResolvedValue({ success: false, balances: {} }),
}));

jest.mock('@/lib/byeMoneyApi', () => ({
    getConversionRateWithByeMoney: jest.fn().mockResolvedValue(null),
}));

jest.mock('@/store/useLightStore', () => ({
    triggerLightUpdate: jest.fn(),
}));

describe('Responsive admin tables (Products, Articles, Courses)', () => {
    test('ProductsTable renders mobile card data-label attributes', () => {
        render(
            <ProductsTable
                initialProducts={[
                    {
                        id: 1,
                        documentId: 'prod-1',
                        title: 'کتاب نمونه',
                        slug: 'sample-book',
                        price: 120000,
                        discountPercent: 0,
                        stock: 10,
                        isAvailable: true,
                        hasVariants: false,
                        variants: [],
                        publishedAt: '2026-01-01T00:00:00.000Z',
                        images: [],
                    },
                ]}
            />
        );

        const row = screen.getByText('کتاب نمونه').closest('tr');
        const cells = within(row).getAllByRole('cell');
        expect(cells[0]).toHaveAttribute('data-label', 'تصویر');
        expect(cells[2]).toHaveAttribute('data-label', 'قیمت (تومان)');
        expect(cells[3]).toHaveAttribute('data-label', 'موجودی');
        expect(cells[4]).toHaveAttribute('data-label', 'وضعیت');
        expect(cells[5]).toHaveAttribute('data-label', 'در دسترس');
    });

    test('ArticlesTable renders mobile card data-label attributes', () => {
        render(
            <ArticlesTable
                initialArticles={[
                    {
                        id: 1,
                        documentId: 'art-1',
                        title: 'مقاله نمونه',
                        slug: 'sample-article',
                        excerpt: 'خلاصه مقاله',
                        publishedAt: '2026-01-01T00:00:00.000Z',
                        cover: null,
                    },
                ]}
            />
        );

        const row = screen.getByText('مقاله نمونه').closest('tr');
        const cells = within(row).getAllByRole('cell');
        expect(cells[0]).toHaveAttribute('data-label', 'تصویر کاور');
        expect(cells[2]).toHaveAttribute('data-label', 'خلاصه');
        expect(cells[3]).toHaveAttribute('data-label', 'وضعیت انتشار');
    });

    test('CoursesTable renders mobile card data-label attributes', () => {
        render(
            <CoursesTable
                initialCourses={[
                    {
                        id: 1,
                        documentId: 'crs-1',
                        title: 'دوره نمونه',
                        slug: 'sample-course',
                        price: 500000,
                        discountPercent: 0,
                        isFree: false,
                        isChaptered: true,
                        publishedAt: '2026-01-01T00:00:00.000Z',
                        media: [],
                    },
                ]}
            />
        );

        const row = screen.getByText('دوره نمونه').closest('tr');
        const cells = within(row).getAllByRole('cell');
        expect(cells[0]).toHaveAttribute('data-label', 'تصویر');
        expect(cells[2]).toHaveAttribute('data-label', 'قیمت (تومان)');
        expect(cells[3]).toHaveAttribute('data-label', 'نوع');
        expect(cells[4]).toHaveAttribute('data-label', 'فصل‌بندی');
        expect(cells[5]).toHaveAttribute('data-label', 'وضعیت انتشار');
    });

    test('CommentsManager renders mobile card data-label attributes', () => {
        render(
            <CommentsManager
                initialComments={[
                    {
                        id: 10,
                        documentId: 'cmt-10',
                        name: 'کاربر تست',
                        content: 'متن نظر نمونه',
                        isApproved: true,
                        relatedType: 'محصول',
                        relatedTitle: 'کتاب تست',
                        relatedUrl: '/shop/test',
                        createdAt: '2026-01-01T00:00:00.000Z',
                    },
                ]}
            />
        );

        const row = screen.getByText('کاربر تست').closest('tr');
        const cells = within(row).getAllByRole('cell');
        expect(cells[1]).toHaveAttribute('data-label', 'متن نظر');
        expect(cells[2]).toHaveAttribute('data-label', 'مربوط به');
        expect(cells[3]).toHaveAttribute('data-label', 'تاریخ');
        expect(cells[4]).toHaveAttribute('data-label', 'وضعیت');
    });

    test('MessagesTable renders mobile card data-label attributes', () => {
        render(
            <MessagesTable
                initialMessages={[
                    {
                        id: 1,
                        documentId: 'msg-1',
                        name: 'علی رضایی',
                        subject: 'سؤال درباره سفارش',
                        contactInfo: '09120000000',
                        isRead: false,
                        createdAt: '2026-01-01T00:00:00.000Z',
                    },
                ]}
            />
        );

        const row = screen.getByText('علی رضایی').closest('tr');
        const cells = within(row).getAllByRole('cell');
        expect(cells[0]).toHaveAttribute('data-label', 'ردیف');
        expect(cells[2]).toHaveAttribute('data-label', 'موضوع');
        expect(cells[3]).toHaveAttribute('data-label', 'راه ارتباطی');
        expect(cells[4]).toHaveAttribute('data-label', 'تاریخ');
        expect(cells[5]).toHaveAttribute('data-label', 'وضعیت');
    });

    test('CouponsTable renders mobile card data-label attributes', () => {
        render(
            <CouponsTable
                initialCoupons={[
                    {
                        id: 1,
                        documentId: 'cpn-1',
                        code: 'NOR10',
                        title: 'تخفیف نوروز',
                        discountType: 'percentage',
                        discountValue: 10,
                        appliesToAllProducts: true,
                        appliesToAllCourses: true,
                        usedCount: 2,
                        maxUsage: 50,
                        expiresAt: '2027-01-01T00:00:00.000Z',
                        isActive: true,
                    },
                ]}
            />
        );

        const row = screen.getByText('NOR10').closest('tr');
        const cells = within(row).getAllByRole('cell');
        expect(cells[1]).toHaveAttribute('data-label', 'عنوان');
        expect(cells[2]).toHaveAttribute('data-label', 'میزان تخفیف');
        expect(cells[3]).toHaveAttribute('data-label', 'شمول');
        expect(cells[4]).toHaveAttribute('data-label', 'مصرف');
        expect(cells[5]).toHaveAttribute('data-label', 'تاریخ انقضا');
        expect(cells[6]).toHaveAttribute('data-label', 'وضعیت');
    });

    test('UsersTable renders mobile card data-label attributes', () => {
        render(
            <PermissionsProvider initialPermissions={[]}>
                <UsersTable
                    initialUsers={[
                        {
                            id: 1,
                            documentId: 'usr-1',
                            username: 'sara',
                            firstName: 'سارا',
                            lastName: 'محمدی',
                            phoneNumber: '09121112233',
                            role: 'user',
                            noorBalance: 100,
                            giftBalance: 20,
                            createdAt: '2026-01-01T00:00:00.000Z',
                        },
                    ]}
                />
            </PermissionsProvider>
        );

        const row = screen.getByText('سارا محمدی').closest('tr');
        const cells = within(row).getAllByRole('cell');
        expect(cells[0]).toHaveAttribute('data-label', 'انتخاب');
        expect(cells[1]).toHaveAttribute('data-label', 'شماره');
        expect(cells[3]).toHaveAttribute('data-label', 'شماره موبایل');
        expect(cells[4]).toHaveAttribute('data-label', 'نقش');
        expect(cells[5]).toHaveAttribute('data-label', 'موجودی نور');
        expect(cells[6]).toHaveAttribute('data-label', 'تاریخ عضویت');
    });
});
