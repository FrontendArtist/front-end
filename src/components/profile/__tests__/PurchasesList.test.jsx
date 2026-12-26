import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import PurchasesList from '../PurchasesList';
import { useSession } from 'next-auth/react';
import { useOrdersStore } from '@/store/useOrdersStore';
import { fetchProfileCartData } from '@/lib/client/profileClientApi';

jest.mock('next-auth/react');
jest.mock('@/store/useOrdersStore');
jest.mock('@/lib/client/profileClientApi');
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock('next/link', () => {
    return ({ children, href, className, style }) => (
        <a href={href} className={className} style={style}>
            {children}
        </a>
    );
});

describe('PurchasesList Component', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        useOrdersStore.getState = jest.fn(() => ({ fetchOrders: jest.fn() }));
        global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) });
    });

    it('renders courses from user.courses (Noor purchase) when orders are empty', async () => {
        useOrdersStore.mockReturnValue({
            orders: [],
            isLoading: false,
            error: null,
            fetchOrders: jest.fn(),
            hasFetched: true,
        });

        useSession.mockReturnValue({
            data: {
                user: {
                    id: 35,
                    documentId: 'kxeokzal4md7xdbh0k5x3hdc',
                    courses: [
                        {
                            id: 126,
                            documentId: 'rjmfjwsdlye17u1ojlwrqxxv',
                            title: 'ازدواج کائناتی',
                            slug: 'ezdevaj',
                            price: 1300000,
                        }
                    ]
                }
            },
            status: 'authenticated'
        });

        fetchProfileCartData.mockResolvedValue({ courses: [] });

        render(<PurchasesList />);

        await waitFor(() => {
            expect(screen.getByText('ازدواج کائناتی')).toBeInTheDocument();
        });

        // Verify link points to the course page
        const viewLink = screen.getByRole('link', { name: 'مشاهده' });
        expect(viewLink).toHaveAttribute('href', '/courses/ezdevaj');
    });

    it('merges common courses from paid orders and user.courses without duplication', async () => {
        useOrdersStore.mockReturnValue({
            orders: [
                {
                    id: 211,
                    orderStatus: 'paid',
                    paymentStatus: 'paid',
                    items: [
                        {
                            __component: 'order.course-order-item',
                            id: 101,
                            courseId: 124,
                            slug: 'nejatmali',
                            title: 'نجات از مشکلات مالی',
                            price: 100000,
                        }
                    ]
                }
            ],
            isLoading: false,
            error: null,
            fetchOrders: jest.fn(),
            hasFetched: true,
        });

        useSession.mockReturnValue({
            data: {
                user: {
                    id: 24,
                    courses: [
                        {
                            id: 124,
                            slug: 'nejatmali',
                            title: 'نجات از مشکلات مالی',
                            price: 100000,
                        }
                    ]
                }
            },
            status: 'authenticated'
        });

        fetchProfileCartData.mockResolvedValue({ courses: [] });

        render(<PurchasesList />);

        await waitFor(() => {
            const courseTitles = screen.getAllByText('نجات از مشکلات مالی');
            // Exactly one course item title
            expect(courseTitles).toHaveLength(1);
        });

        expect(screen.getByText('دوره‌های آموزشی (1)')).toBeInTheDocument();
    });

    it('shows the course title and a working link for a ByeMoney chapter purchase without slug', async () => {
        useOrdersStore.mockReturnValue({
            orders: [
                {
                    id: 'cart:11111111-1111-1111-1111-111111111111',
                    orderStatus: 'paid',
                    paymentStatus: 'paid',
                    items: [
                        {
                            type: 'chapter',
                            integrationId: 'chapter-uuid-78',
                            externalCourseId: 'chapter-uuid-78',
                            parentExternalId: 'course-doc-118',
                            courseDocumentId: 'course-doc-118',
                            price: 250000
                        }
                    ]
                }
            ],
            isLoading: false,
            error: null,
            fetchOrders: jest.fn(),
            hasFetched: true,
        });

        useSession.mockReturnValue({
            data: { user: { id: 77, courses: [] } },
            status: 'authenticated'
        });

        fetchProfileCartData.mockResolvedValue({ courses: [] });
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                data: [
                    {
                        id: 118,
                        documentId: 'course-doc-118',
                        slug: 'khakbeaflak',
                        title: 'خاک به افلاک',
                        chapters: [
                            { id: 78, integrationId: 'chapter-uuid-78', title: 'فصل اول' }
                        ]
                    }
                ]
            })
        });

        render(<PurchasesList />);

        await waitFor(() => {
            expect(screen.getByText('خاک به افلاک (فصل اول)')).toBeInTheDocument();
        });

        expect(screen.getByText('فصل آموزشی')).toBeInTheDocument();
        const viewLink = screen.getByRole('link', { name: 'مشاهده' });
        expect(viewLink).toHaveAttribute('href', '/courses/khakbeaflak');
    });

    it('links a ByeMoney purchase row that only carries courseTitle', async () => {
        useOrdersStore.mockReturnValue({
            orders: [
                {
                    id: 'purchase:22222222-2222-2222-2222-222222222222',
                    orderStatus: 'paid',
                    paymentStatus: 'paid',
                    items: [
                        {
                            type: 'course',
                            documentId: 'purchase:22222222-2222-2222-2222-222222222222',
                            title: 'خاک به افلاک',
                            courseTitle: 'خاک به افلاک',
                            price: 250000
                        }
                    ]
                }
            ],
            isLoading: false,
            error: null,
            fetchOrders: jest.fn(),
            hasFetched: true,
        });

        useSession.mockReturnValue({
            data: { user: { id: 78, courses: [] } },
            status: 'authenticated'
        });

        fetchProfileCartData.mockResolvedValue({ courses: [] });
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                data: [
                    { id: 118, documentId: 'course-doc-118', slug: 'khakbeaflak', title: 'خاک به افلاک', chapters: [] }
                ]
            })
        });

        render(<PurchasesList />);

        await waitFor(() => {
            expect(screen.getByRole('link', { name: 'مشاهده' })).toHaveAttribute('href', '/courses/khakbeaflak');
        });
    });

    it('shows empty state when no courses and no products exist', async () => {
        useOrdersStore.mockReturnValue({
            orders: [],
            isLoading: false,
            error: null,
            fetchOrders: jest.fn(),
            hasFetched: true,
        });

        useSession.mockReturnValue({
            data: {
                user: {
                    id: 99,
                    courses: []
                }
            },
            status: 'authenticated'
        });

        fetchProfileCartData.mockResolvedValue({ courses: [] });

        render(<PurchasesList />);

        await waitFor(() => {
            expect(screen.getByRole('heading', { name: 'خریدهای من' })).toBeInTheDocument();
            expect(screen.getByText('شما تاکنون محصول یا دوره‌ای خریداری نکرده‌اید.')).toBeInTheDocument();
        });
    });

    it('expands and collapses purchase sections when toggled', async () => {
        useOrdersStore.mockReturnValue({
            orders: [
                {
                    id: 501,
                    orderNumber: 'ORD-501',
                    orderStatus: 'paid',
                    paymentStatus: 'paid',
                    items: [
                        {
                            __component: 'order.course-order-item',
                            id: 201,
                            courseId: 124,
                            slug: 'nejatmali',
                            title: 'نجات از مشکلات مالی',
                            price: 100000,
                        },
                        {
                            type: 'product',
                            id: 301,
                            slug: 'book-1',
                            title: 'کتاب طرح الهی',
                            price: 250000,
                        }
                    ]
                }
            ],
            isLoading: false,
            error: null,
            fetchOrders: jest.fn(),
            hasFetched: true,
        });

        useSession.mockReturnValue({
            data: { user: { id: 24, courses: [] } },
            status: 'authenticated'
        });

        fetchProfileCartData.mockResolvedValue({ courses: [] });

        render(<PurchasesList />);

        await waitFor(() => {
            expect(screen.getByText('نجات از مشکلات مالی')).toBeInTheDocument();
            expect(screen.getByText('کتاب طرح الهی')).toBeInTheDocument();
        });

        // Both sections are expanded by default
        const coursesToggle = screen.getByRole('button', { name: /دوره‌های آموزشی \(1\)/ });
        const productsToggle = screen.getByRole('button', { name: /محصولات فیزیکی \(1\)/ });
        expect(coursesToggle).toHaveAttribute('aria-expanded', 'true');
        expect(productsToggle).toHaveAttribute('aria-expanded', 'true');

        // Collapse courses section
        fireEvent.click(coursesToggle);
        expect(coursesToggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText('نجات از مشکلات مالی')).not.toBeInTheDocument();
        expect(screen.getByText('کتاب طرح الهی')).toBeInTheDocument();

        // Expand courses section again
        fireEvent.click(coursesToggle);
        expect(coursesToggle).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByText('نجات از مشکلات مالی')).toBeInTheDocument();

        // Collapse products section
        fireEvent.click(productsToggle);
        expect(productsToggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText('کتاب طرح الهی')).not.toBeInTheDocument();
    });

    it('keeps Product variants with non-null parentExternalId under physical products and never under courses/chapters', async () => {
        useOrdersStore.mockReturnValue({
            orders: [
                {
                    id: 'cart:33333333-3333-3333-3333-333333333333',
                    orderStatus: 'paid',
                    paymentStatus: 'paid',
                    items: [
                        {
                            id: 'variant-uuid-1',
                            productExternalId: 'variant-uuid-1',
                            parentExternalId: 'parent-prod-doc-1',
                            type: 'product',
                            itemType: 'Product',
                            __component: 'order.product-order-item',
                            title: 'کتاب - جلد سخت',
                            price: 120,
                            quantity: 1,
                        },
                        {
                            id: 'variant-uuid-2',
                            externalItemId: 'variant-uuid-2',
                            parentExternalId: 'course-doc-118',
                            itemType: 'product',
                            title: 'دفترچه یادداشت فصل ۱',
                            price: 50,
                            quantity: 2,
                        }
                    ]
                }
            ],
            isLoading: false,
            error: null,
            fetchOrders: jest.fn(),
            hasFetched: true,
        });

        useSession.mockReturnValue({
            data: { user: { id: 88, courses: [] } },
            status: 'authenticated'
        });

        fetchProfileCartData.mockResolvedValue({ courses: [] });
        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({
                data: [
                    { id: 118, documentId: 'course-doc-118', slug: 'khakbeaflak', title: 'خاک به افلاک', chapters: [] }
                ]
            })
        });

        render(<PurchasesList />);

        await waitFor(() => {
            expect(screen.getByText('کتاب - جلد سخت')).toBeInTheDocument();
            expect(screen.getByText('دفترچه یادداشت فصل ۱')).toBeInTheDocument();
        });

        expect(screen.getByRole('button', { name: /محصولات فیزیکی \(2\)/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /دوره‌های آموزشی/ })).not.toBeInTheDocument();
        expect(screen.getAllByText('محصول فیزیکی')).toHaveLength(2);
        expect(screen.queryByText('فصل آموزشی')).not.toBeInTheDocument();
    });
});
