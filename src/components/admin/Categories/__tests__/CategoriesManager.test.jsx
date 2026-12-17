import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import CategoriesManager from '../CategoriesManager';
import {
    createAdminCategory,
    deleteAdminCategory,
    toggleCategoryPublish,
    updateAdminCategory,
} from '@/lib/client/admin/categoriesClient';

const mockRefresh = jest.fn();

jest.mock('next/navigation', () => ({
    useRouter: () => ({ refresh: mockRefresh }),
}));

jest.mock('@/lib/client/admin/categoriesClient', () => ({
    fetchAdminCategories: jest.fn(),
    createAdminCategory: jest.fn(),
    updateAdminCategory: jest.fn(),
    toggleCategoryPublish: jest.fn(),
    deleteAdminCategory: jest.fn(),
}));

jest.mock('@/lib/client/admin/mediaClient', () => ({
    uploadMedia: jest.fn(),
}));

const INITIAL_CATEGORIES = [
    {
        id: 1,
        documentId: 'cat-root-1',
        name: 'کتاب‌ها',
        slug: 'books',
        image: null,
        parentDocumentId: null,
        parentName: null,
        productsCount: 5,
        publishedAt: '2026-01-01T00:00:00.000Z',
    },
    {
        id: 2,
        documentId: 'cat-sub-1',
        name: 'تفسیر قرآن',
        slug: 'tafsir',
        image: null,
        parentDocumentId: 'cat-root-1',
        parentName: 'کتاب‌ها',
        productsCount: 2,
        publishedAt: '2026-01-02T00:00:00.000Z',
    },
    {
        id: 3,
        documentId: 'cat-root-2',
        name: 'صنایع دستی',
        slug: 'crafts',
        image: null,
        parentDocumentId: null,
        parentName: null,
        productsCount: 0,
        publishedAt: null,
    },
];

function createDragEvent(dataStore = {}) {
    return {
        dataTransfer: {
            effectAllowed: 'all',
            dropEffect: 'move',
            setData: (k, v) => {
                dataStore[k] = v;
            },
            getData: (k) => dataStore[k] || '',
        },
    };
}

describe('CategoriesManager', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('renders root categories and nested subcategories in list tab', () => {
        render(<CategoriesManager initialCategories={INITIAL_CATEGORIES} />);

        expect(screen.getByRole('heading', { level: 1, name: 'مدیریت دسته‌بندی‌ها' })).toBeInTheDocument();
        expect(screen.getByText('کتاب‌ها')).toBeInTheDocument();
        expect(screen.getByText('تفسیر قرآن')).toBeInTheDocument();
        expect(screen.getByText('صنایع دستی')).toBeInTheDocument();
        const subRow = screen.getByText('تفسیر قرآن').closest('tr');
        expect(within(subRow).getByText('زیر‌دسته', { selector: 'span' })).toBeInTheDocument();
        expect(screen.getByText('پیش‌نویس')).toBeInTheDocument();
    });

    test('search filters categories while preserving parent context', () => {
        render(<CategoriesManager initialCategories={INITIAL_CATEGORIES} />);

        const searchInput = screen.getByPlaceholderText('جستجو (نام، اسلاگ)...');
        fireEvent.change(searchInput, { target: { value: 'تفسیر' } });

        expect(screen.getByText('تفسیر قرآن')).toBeInTheDocument();
        expect(screen.getByText('کتاب‌ها')).toBeInTheDocument();
        expect(screen.queryByText('صنایع دستی')).not.toBeInTheDocument();
    });

    test('creates a new root category and a subcategory with pre-selected parent', async () => {
        createAdminCategory
            .mockResolvedValueOnce({
                category: {
                    id: 4,
                    documentId: 'cat-new-root',
                    name: 'پوشاک',
                    slug: 'clothing',
                    image: null,
                    parentDocumentId: null,
                    parentName: null,
                    productsCount: 0,
                    publishedAt: '2026-01-03T00:00:00.000Z',
                },
            })
            .mockResolvedValueOnce({
                category: {
                    id: 5,
                    documentId: 'cat-new-sub',
                    name: 'عبا',
                    slug: 'aba',
                    image: null,
                    parentDocumentId: 'cat-new-root',
                    parentName: 'پوشاک',
                    productsCount: 0,
                    publishedAt: '2026-01-03T00:00:00.000Z',
                },
            });

        render(<CategoriesManager initialCategories={INITIAL_CATEGORIES} />);

        fireEvent.click(screen.getByRole('button', { name: 'دسته‌بندی جدید' }));
        const dialog = screen.getByRole('dialog');
        fireEvent.change(within(dialog).getByLabelText(/نام دسته‌بندی/), { target: { value: 'پوشاک' } });
        fireEvent.change(within(dialog).getByLabelText(/اسلاگ/), { target: { value: 'clothing' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'ایجاد دسته‌بندی' }));

        await waitFor(() => expect(createAdminCategory).toHaveBeenCalledWith({
            name: 'پوشاک',
            slug: 'clothing',
            parent: null,
            image: null,
            isPublished: true,
        }));
        expect(await screen.findByText('پوشاک')).toBeInTheDocument();

        const newRootRow = screen.getByText('پوشاک').closest('tr');
        fireEvent.click(within(newRootRow).getByRole('button', { name: 'زیر‌دسته' }));

        const subDialog = screen.getByRole('dialog');
        expect(within(subDialog).getByRole('heading', { name: 'افزودن زیر‌دسته جدید' })).toBeInTheDocument();
        fireEvent.change(within(subDialog).getByLabelText(/نام دسته‌بندی/), { target: { value: 'عبا' } });
        fireEvent.change(within(subDialog).getByLabelText(/اسلاگ/), { target: { value: 'aba' } });
        fireEvent.click(within(subDialog).getByRole('button', { name: 'ایجاد دسته‌بندی' }));

        await waitFor(() => expect(createAdminCategory).toHaveBeenLastCalledWith({
            name: 'عبا',
            slug: 'aba',
            parent: 'cat-new-root',
            image: null,
            isPublished: true,
        }));
        expect(await screen.findByText('عبا')).toBeInTheDocument();
    });

    test('edits an existing category and updates UI', async () => {
        updateAdminCategory.mockResolvedValueOnce({
            category: {
                ...INITIAL_CATEGORIES[2],
                name: 'صنایع دستی سنتی',
                slug: 'traditional-crafts',
            },
        });

        render(<CategoriesManager initialCategories={INITIAL_CATEGORIES} />);
        const row = screen.getByText('صنایع دستی').closest('tr');
        fireEvent.click(within(row).getByRole('button', { name: 'ویرایش' }));

        const dialog = screen.getByRole('dialog');
        fireEvent.change(within(dialog).getByLabelText(/نام دسته‌بندی/), { target: { value: 'صنایع دستی سنتی' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'ذخیره تغییرات' }));

        await waitFor(() => expect(updateAdminCategory).toHaveBeenCalledWith('cat-root-2', expect.objectContaining({
            name: 'صنایع دستی سنتی',
        })));
        expect(await screen.findByText('صنایع دستی سنتی')).toBeInTheDocument();
    });

    test('deletes a category with AdminConfirmDialog and warns about children', async () => {
        deleteAdminCategory.mockResolvedValueOnce({ success: true });
        render(<CategoriesManager initialCategories={INITIAL_CATEGORIES} />);

        const row = screen.getByText('کتاب‌ها').closest('tr');
        fireEvent.click(within(row).getByRole('button', { name: 'حذف' }));

        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText(/زیر‌دسته/)).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole('button', { name: 'بله، حذف کن' }));

        await waitFor(() => expect(deleteAdminCategory).toHaveBeenCalledWith('cat-root-1'));
        await waitFor(() => expect(screen.queryByText('کتاب‌ها')).not.toBeInTheDocument());
        expect(screen.getByText('تفسیر قرآن')).toBeInTheDocument();
    });

    test('switches to organize tab and stages drag-and-drop moves until save or cancel', async () => {
        updateAdminCategory
            .mockResolvedValueOnce({
                category: {
                    ...INITIAL_CATEGORIES[2],
                    parentDocumentId: 'cat-root-1',
                    parentName: 'کتاب‌ها',
                },
            })
            .mockResolvedValueOnce({
                category: {
                    ...INITIAL_CATEGORIES[1],
                    parentDocumentId: null,
                    parentName: null,
                },
            });

        render(<CategoriesManager initialCategories={INITIAL_CATEGORIES} />);

        fireEvent.click(screen.getByRole('tab', { name: /مرتب‌سازی و ساختار/ }));
        expect(screen.getByTestId('root-drop-zone')).toBeInTheDocument();

        const dataStore = {};
        const craftsNode = screen.getByTestId('organize-node-cat-root-2');
        const booksNode = screen.getByTestId('organize-node-cat-root-1');
        const tafsirNode = screen.getByTestId('organize-node-cat-sub-1');
        const rootZone = screen.getByTestId('root-drop-zone');

        // 1. Drag root-2 (صنایع دستی) onto root-1 (کتاب‌ها) -> staged only, no API call yet
        fireEvent.dragStart(craftsNode, createDragEvent(dataStore));
        fireEvent.dragOver(booksNode, createDragEvent(dataStore));
        fireEvent.drop(booksNode, createDragEvent(dataStore));

        expect(updateAdminCategory).not.toHaveBeenCalled();
        expect(screen.getByText('۱ تغییر ساختار ذخیره نشده دارید')).toBeInTheDocument();

        // 2. Drag sub-1 (تفسیر قرآن) onto root drop zone -> 2 staged changes
        const rootStore = {};
        fireEvent.dragStart(tafsirNode, createDragEvent(rootStore));
        fireEvent.dragOver(rootZone, createDragEvent(rootStore));
        fireEvent.drop(rootZone, createDragEvent(rootStore));

        expect(updateAdminCategory).not.toHaveBeenCalled();
        expect(screen.getByText('۲ تغییر ساختار ذخیره نشده دارید')).toBeInTheDocument();

        // 3. Circular guard: drag کتاب‌ها onto its child صنایع دستی -> blocked
        const circularStore = {};
        fireEvent.dragStart(screen.getByTestId('organize-node-cat-root-1'), createDragEvent(circularStore));
        fireEvent.dragOver(screen.getByTestId('organize-node-cat-root-2'), createDragEvent(circularStore));
        fireEvent.drop(screen.getByTestId('organize-node-cat-root-2'), createDragEvent(circularStore));

        expect(await screen.findByText('نمی‌توان یک دسته‌بندی را داخل زیر‌دستهٔ خودش قرار داد')).toBeInTheDocument();
        expect(updateAdminCategory).not.toHaveBeenCalled();

        // 4. Cancel reverts all staged changes without calling API
        fireEvent.click(screen.getByRole('button', { name: 'لغو تغییرات' }));
        expect(screen.queryByText(/تغییر ساختار ذخیره نشده دارید/)).not.toBeInTheDocument();
        expect(await screen.findByText('تغییرات ساختار لغو شد')).toBeInTheDocument();
        expect(updateAdminCategory).not.toHaveBeenCalled();

        // 5. Re-stage both moves and click Save -> calls API for both
        const s1 = {};
        fireEvent.dragStart(screen.getByTestId('organize-node-cat-root-2'), createDragEvent(s1));
        fireEvent.dragOver(screen.getByTestId('organize-node-cat-root-1'), createDragEvent(s1));
        fireEvent.drop(screen.getByTestId('organize-node-cat-root-1'), createDragEvent(s1));

        const s2 = {};
        fireEvent.dragStart(screen.getByTestId('organize-node-cat-sub-1'), createDragEvent(s2));
        fireEvent.dragOver(screen.getByTestId('root-drop-zone'), createDragEvent(s2));
        fireEvent.drop(screen.getByTestId('root-drop-zone'), createDragEvent(s2));

        fireEvent.click(screen.getByRole('button', { name: 'ذخیره تغییرات' }));

        await waitFor(() => expect(updateAdminCategory).toHaveBeenCalledTimes(2));
        expect(updateAdminCategory).toHaveBeenCalledWith('cat-root-2', {
            parent: 'cat-root-1',
            isPublished: false,
        });
        expect(updateAdminCategory).toHaveBeenCalledWith('cat-sub-1', {
            parent: null,
            isPublished: true,
        });
        expect(await screen.findByText('۲ تغییر ساختار با موفقیت ذخیره شد')).toBeInTheDocument();
        expect(screen.queryByText(/تغییر ساختار ذخیره نشده دارید/)).not.toBeInTheDocument();
    });

    test('supports touch/pointer drag on mobile drag handle and prompts when switching tabs with unsaved changes', async () => {
        const originalElementsFromPoint = document.elementsFromPoint;

        render(<CategoriesManager initialCategories={INITIAL_CATEGORIES} />);
        fireEvent.click(screen.getByRole('tab', { name: /مرتب‌سازی و ساختار/ }));

        const craftsHandle = screen.getByTestId('drag-handle-cat-root-2');
        const booksNode = screen.getByTestId('organize-node-cat-root-1');

        document.elementsFromPoint = jest.fn(() => [booksNode]);

        try {
            fireEvent.pointerDown(craftsHandle, {
                pointerType: 'touch',
                clientX: 100,
                clientY: 200,
            });
            fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientX: 100, clientY: 120 }));
            fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientX: 100, clientY: 120 }));
        } finally {
            document.elementsFromPoint = originalElementsFromPoint;
        }

        expect(screen.getByText('۱ تغییر ساختار ذخیره نشده دارید')).toBeInTheDocument();
        expect(updateAdminCategory).not.toHaveBeenCalled();

        // Switching tab while unsaved changes exist opens confirm dialog
        fireEvent.click(screen.getByRole('tab', { name: /لیست دسته‌بندی‌ها/ }));
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText(/تغییرات ذخیره نشده/)).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole('button', { name: 'بله، تغییرات را لغو کن' }));

        expect(screen.getByRole('tab', { name: /لیست دسته‌بندی‌ها/ })).toHaveAttribute('aria-selected', 'true');
    });

    test('toggles category publish/unpublish status optimistically and rolls back on failure', async () => {
        toggleCategoryPublish
            .mockResolvedValueOnce({
                category: {
                    ...INITIAL_CATEGORIES[0],
                    publishedAt: null,
                },
            })
            .mockRejectedValueOnce(new Error('خطای انتشار'));

        render(<CategoriesManager initialCategories={INITIAL_CATEGORIES} />);

        const booksRow = screen.getByText('کتاب‌ها').closest('tr');
        const booksToggle = within(booksRow).getByRole('checkbox', { name: 'تاگل انتشار کتاب‌ها' });
        expect(booksToggle).toBeChecked();

        // 1. Unpublish published category
        fireEvent.click(booksToggle);
        await waitFor(() => expect(toggleCategoryPublish).toHaveBeenCalledWith('cat-root-1', false));
        expect(await screen.findByText('دسته‌بندی «کتاب‌ها» به پیش‌نویس منتقل شد')).toBeInTheDocument();
        expect(booksToggle).not.toBeChecked();
        expect(within(booksRow).getByText('پیش‌نویس')).toBeInTheDocument();

        // 2. Roll back on failure when toggling draft category
        const craftsRow = screen.getByText('صنایع دستی').closest('tr');
        const craftsToggle = within(craftsRow).getByRole('checkbox', { name: 'تاگل انتشار صنایع دستی' });
        expect(craftsToggle).not.toBeChecked();

        fireEvent.click(craftsToggle);
        await waitFor(() => expect(toggleCategoryPublish).toHaveBeenCalledWith('cat-root-2', true));
        expect(await screen.findByText('خطای انتشار')).toBeInTheDocument();
        expect(craftsToggle).not.toBeChecked();
        expect(within(craftsRow).getByText('پیش‌نویس')).toBeInTheDocument();
    });
});
