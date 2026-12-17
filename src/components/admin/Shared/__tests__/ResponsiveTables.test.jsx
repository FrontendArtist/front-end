import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProductsTable from '@/components/admin/Products/ProductsTable';
import ArticlesTable from '@/components/admin/Articles/ArticlesTable';
import CoursesTable from '@/components/admin/Courses/CoursesTable';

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
});
