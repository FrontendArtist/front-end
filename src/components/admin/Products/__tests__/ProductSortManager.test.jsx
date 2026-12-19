import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProductSortManager from '../ProductSortManager';
import { saveProductOrder } from '@/lib/client/admin/productsClient';

jest.mock('@/lib/client/admin/productsClient', () => ({
    saveProductOrder: jest.fn(),
}));

const INITIAL_PRODUCTS = [
    {
        id: 1,
        documentId: 'doc-1',
        title: 'محصول اول',
        slug: 'prod-1',
        displayOrder: 1,
        viewCount: 120,
        inStock: true,
        publishedAt: '2026-12-01T00:00:00Z',
        images: [],
        categories: [{ name: 'کتاب' }],
    },
    {
        id: 2,
        documentId: 'doc-2',
        title: 'محصول دوم',
        slug: 'prod-2',
        displayOrder: 2,
        viewCount: 45,
        inStock: true,
        publishedAt: '2026-12-02T00:00:00Z',
        images: [],
        categories: [{ name: 'هدایا' }],
    },
    {
        id: 3,
        documentId: 'doc-3',
        title: 'محصول سوم',
        slug: 'prod-3',
        displayOrder: 3,
        viewCount: 10,
        inStock: false,
        publishedAt: null,
        images: [],
        categories: [],
    },
];

describe('ProductSortManager', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        saveProductOrder.mockResolvedValue({ success: true, updatedCount: 3 });
    });

    test('moves items up, down, and jumps to rank 1, then saves exact 1..N payload', async () => {
        render(<ProductSortManager initialProducts={INITIAL_PRODUCTS} />);

        const saveBtn = screen.getByRole('button', { name: 'ذخیره چیدمان' });
        expect(saveBtn).toBeDisabled();

        // Jump محصول سوم to rank 1
        fireEvent.click(screen.getByRole('button', { name: 'انتقال محصول سوم به رتبه ۱' }));
        expect(screen.getByText('تغییرات ذخیره نشده')).toBeInTheDocument();
        expect(saveBtn).not.toBeDisabled();

        // Move محصول دوم up (from index 2 -> 1)
        fireEvent.click(screen.getByRole('button', { name: 'انتقال محصول دوم به بالا' }));

        fireEvent.click(saveBtn);

        await waitFor(() => {
            expect(saveProductOrder).toHaveBeenCalledWith([
                { documentId: 'doc-3', displayOrder: 1 },
                { documentId: 'doc-2', displayOrder: 2 },
                { documentId: 'doc-1', displayOrder: 3 },
            ]);
        });

        await waitFor(() => {
            expect(screen.getByText('چیدمان محصولات با موفقیت ذخیره شد')).toBeInTheDocument();
        });
    });

    test('supports jumping via rank input and resetting unsaved changes', () => {
        render(<ProductSortManager initialProducts={INITIAL_PRODUCTS} />);

        const input = screen.getByLabelText('رتبه محصول محصول دوم');
        fireEvent.change(input, { target: { value: '1' } });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(screen.getByText('تغییرات ذخیره نشده')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'بازنشانی تغییرات' }));
        expect(screen.queryByText('تغییرات ذخیره نشده')).not.toBeInTheDocument();
    });
});
