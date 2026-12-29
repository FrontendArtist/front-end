import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProductForm from '../ProductForm';
import { createProduct, updateProduct } from '@/lib/client/admin/productsClient';

const mockPush = jest.fn();
const mockRefresh = jest.fn();

jest.mock('next/navigation', () => ({
    useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
}));

jest.mock('@/lib/client/admin/productsClient', () => ({
    createProduct: jest.fn(),
    updateProduct: jest.fn(),
    deleteProduct: jest.fn(),
}));

jest.mock('@/lib/client/admin/mediaClient', () => ({
    uploadMedia: jest.fn(),
}));

jest.mock('@/lib/api', () => ({
    STRAPI_API_URL: 'http://localhost:1337',
}));

const SHIPPING_ORIGINS = [
    { id: 1, documentId: 'origin-tabriz', originId: 'tabriz', displayName: 'تبریز', cityName: 'تبریز' },
    { id: 2, documentId: 'origin-ramsar', originId: 'ramsar', displayName: 'انبار رامسر', cityName: 'رامسر' },
];

const CATEGORIES = [
    { id: 10, documentId: 'cat-1', name: 'محصولات فرهنگی' },
];

const TAGS = [
    { id: 20, documentId: 'tag-1', name: 'ویژه' },
];

const EXISTING_PRODUCT = {
    id: 1,
    documentId: 'prod-1',
    title: 'کتاب نمونه',
    slug: 'sample-book',
    shortDescription: 'توضیح کوتاه تست',
    description: [{ type: 'paragraph', children: [{ type: 'text', text: 'توضیح کامل تست' }] }],
    specifications: [{ key: 'جنس', value: 'کاغذ' }],
    price: 150,
    purchasePrice: 100000,
    weight: 450,
    boxTypeId: 'box4: جعبه سایز 1 (10×10×15)',
    isFragile: false,
    shippingOrigin: { id: 1, documentId: 'origin-tabriz', originId: 'tabriz', displayName: 'تبریز', cityName: 'تبریز' },
    stock: 12,
    isAvailable: true,
    hasVariants: false,
    variantOptionLabel: '',
    variants: [],
    discountPercent: 10,
    discountUntil: null,
    images: [{ id: 99, documentId: 'img-99', url: '/uploads/test.jpg', name: 'test.jpg' }],
    categories: [{ id: 10, documentId: 'cat-1', name: 'محصولات فرهنگی' }],
    tags: [{ id: 20, documentId: 'tag-1', name: 'ویژه' }],
    comments: [
        { id: 501, documentId: 'cm-1', name: 'علی', content: 'بسیار عالی', rating: 5, isApproved: true },
        { id: 502, documentId: 'cm-2', name: 'زهرا', content: 'در انتظار بررسی', rating: 4, isApproved: false },
    ],
    publishedAt: '2026-01-01T00:00:00.000Z',
};

describe('ProductForm', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        createProduct.mockResolvedValue({ data: { documentId: 'new-prod' } });
        updateProduct.mockResolvedValue({ data: { documentId: 'prod-1' } });
    });

    it('renders all sections in priority order and shows edit-mode comments without sending comments on submit', async () => {
        render(
            <ProductForm
                product={EXISTING_PRODUCT}
                categories={CATEGORIES}
                tags={TAGS}
                shippingOrigins={SHIPPING_ORIGINS}
            />
        );

        expect(screen.getByText('اطلاعات اصلی محصول')).toBeInTheDocument();
        expect(screen.getByText('قیمت‌گذاری، موجودی و تنوع‌ها')).toBeInTheDocument();
        expect(screen.getByText('ارسال، انبار و بسته‌بندی')).toBeInTheDocument();
        expect(screen.getByText('تصاویر و گالری محصول')).toBeInTheDocument();
        expect(screen.getByText('توضیحات کامل و مشخصات فنی')).toBeInTheDocument();
        expect(screen.getByText('دسته‌بندی و برچسب‌ها')).toBeInTheDocument();
        expect(screen.getByText('دیدگاه‌های محصول')).toBeInTheDocument();

        expect(screen.getByText('بسیار عالی')).toBeInTheDocument();
        expect(screen.getByText('در انتظار بررسی')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'مدیریت دیدگاه‌ها' })).toHaveAttribute('href', '/admin/comments');

        const originSelect = screen.getByLabelText(/مبدأ ارسال/);
        expect(originSelect).toHaveValue('origin-tabriz');

        fireEvent.change(originSelect, { target: { value: 'origin-ramsar' } });
        fireEvent.click(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' }));

        await waitFor(() => {
            expect(updateProduct).toHaveBeenCalledTimes(1);
        });

        const [, payload] = updateProduct.mock.calls[0];
        expect(payload.shippingOrigin).toBe('origin-ramsar');
        expect(payload.comments).toBeUndefined();
    });

    it('preserves the existing shipping origin and includes variant sku in payload', async () => {
        const productWithVariantDraft = {
            ...EXISTING_PRODUCT,
            hasVariants: true,
            variantOptionLabel: 'وزن',
            variants: [
                {
                    id: 7,
                    integrationId: '11111111-1111-4111-8111-111111111111',
                    title: '۱ کیلویی',
                    sku: 'SKU-1KG',
                    price: 200,
                    purchasePrice: 120000,
                    weight: 1000,
                    boxTypeId: '',
                    stock: 5,
                    isAvailable: true,
                    isDefault: true,
                },
            ],
        };

        render(
            <ProductForm
                product={productWithVariantDraft}
                categories={CATEGORIES}
                tags={TAGS}
                shippingOrigins={SHIPPING_ORIGINS}
            />
        );

        const skuInput = screen.getByPlaceholderText('اختیاری (مثلاً PRD-1KG)');
        expect(skuInput).toHaveValue('SKU-1KG');

        fireEvent.change(skuInput, { target: { value: 'SKU-1KG-NEW' } });
        fireEvent.click(screen.getByRole('button', { name: 'انتشار محصول' }));

        await waitFor(() => {
            expect(updateProduct).toHaveBeenCalledTimes(1);
        });

        const [, payload] = updateProduct.mock.calls[0];
        expect(payload.variants).toHaveLength(1);
        expect(payload.variants[0].sku).toBe('SKU-1KG-NEW');
        expect(payload.shippingOrigin).toBe('origin-tabriz');
    });

    it('does not select a default origin for a new product', () => {
        render(<ProductForm shippingOrigins={SHIPPING_ORIGINS} />);
        expect(screen.getByLabelText(/مبدأ ارسال/)).toHaveValue('');
    });

    it('allows saving a draft without origin but blocks publishing it', async () => {
        render(<ProductForm product={{ ...EXISTING_PRODUCT, shippingOrigin: null }} shippingOrigins={SHIPPING_ORIGINS} />);
        expect(screen.getByLabelText(/مبدأ ارسال/)).toHaveValue('');
        fireEvent.click(screen.getByRole('button', { name: 'انتشار محصول' }));
        expect(await screen.findByText('مبدأ ارسال (انبار) جهت انتشار الزامی است')).toBeInTheDocument();
        expect(updateProduct).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' }));
        await waitFor(() => expect(updateProduct).toHaveBeenCalledTimes(1));
        expect(updateProduct.mock.calls[0][1].shippingOrigin).toBeNull();
    });

    it('sends an explicit null when the selected origin is cleared on draft save', async () => {
        render(<ProductForm product={EXISTING_PRODUCT} shippingOrigins={SHIPPING_ORIGINS} />);
        fireEvent.change(screen.getByLabelText(/مبدأ ارسال/), { target: { value: '' } });
        fireEvent.click(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' }));
        await waitFor(() => expect(updateProduct).toHaveBeenCalledTimes(1));
        expect(updateProduct.mock.calls[0][1].shippingOrigin).toBeNull();
    });

    it('validates purchasePrice and publish-required shipping fields for non-variant products', async () => {
        const incompleteProduct = {
            ...EXISTING_PRODUCT,
            price: '',
            purchasePrice: '',
            weight: '',
            boxTypeId: '',
        };

        render(
            <ProductForm
                product={incompleteProduct}
                categories={CATEGORIES}
                tags={TAGS}
                shippingOrigins={SHIPPING_ORIGINS}
            />
        );

        // Missing purchasePrice blocks even draft save
        fireEvent.click(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' }));
        expect(await screen.findByText('قیمت خرید / تأمین (ریال) الزامی است')).toBeInTheDocument();
        expect(updateProduct).not.toHaveBeenCalled();

        // Fill purchasePrice, then publish should require price > 0, weight > 0, boxTypeId
        fireEvent.change(screen.getByLabelText(/قیمت خرید/), { target: { value: '50000' } });
        fireEvent.click(screen.getByRole('button', { name: 'انتشار محصول' }));
        expect(await screen.findByText('قیمت فروش (نور) جهت انتشار باید بیشتر از صفر باشد')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/قیمت فروش/), { target: { value: '120' } });
        fireEvent.click(screen.getByRole('button', { name: 'انتشار محصول' }));
        expect(await screen.findByText('وزن کالا (گرم) جهت انتشار باید بیشتر از صفر باشد')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/وزن کالا/), { target: { value: '300' } });
        fireEvent.click(screen.getByRole('button', { name: 'انتشار محصول' }));
        expect(await screen.findByText('سایز جعبه پستی جهت انتشار الزامی است')).toBeInTheDocument();
        expect(updateProduct).not.toHaveBeenCalled();
    });

    it('formats price inputs with thousands separators and submits numeric values', async () => {
        render(
            <ProductForm
                product={{ ...EXISTING_PRODUCT, price: 12500, purchasePrice: 1000000 }}
                categories={CATEGORIES}
                tags={TAGS}
                shippingOrigins={SHIPPING_ORIGINS}
            />
        );

        const priceInput = screen.getByLabelText(/قیمت فروش/);
        const purchasePriceInput = screen.getByLabelText(/قیمت خرید/);
        expect(priceInput).toHaveValue('12,500');
        expect(purchasePriceInput).toHaveValue('1,000,000');

        fireEvent.change(priceInput, { target: { value: '250000' } });
        fireEvent.change(purchasePriceInput, { target: { value: '۱,۵۰۰,۰۰۰' } });
        expect(priceInput).toHaveValue('250,000');
        expect(purchasePriceInput).toHaveValue('1,500,000');

        fireEvent.click(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' }));
        await waitFor(() => {
            expect(updateProduct).toHaveBeenCalledTimes(1);
        });

        const [, payload] = updateProduct.mock.calls[0];
        expect(payload.price).toBe(250000);
        expect(payload.purchasePrice).toBe(1500000);
    });

    it('supports region-to-origin filtering when regions are available and preserves existing origin', () => {
        const regionalOrigins = [
            { id: 1, documentId: 'origin-tabriz', originId: 'tabriz', displayName: 'تبریز', cityName: 'تبریز', regionCode: 'west', regionDisplayName: 'غرب' },
            { id: 2, documentId: 'origin-ramsar', originId: 'ramsar', displayName: 'انبار رامسر', cityName: 'رامسر', regionCode: 'north', regionDisplayName: 'شمال' },
            { id: 3, documentId: 'origin-rasht', originId: 'rasht', displayName: 'انبار رشت', cityName: 'رشت', regionCode: 'north', regionDisplayName: 'شمال' },
        ];

        render(
            <ProductForm
                product={EXISTING_PRODUCT}
                categories={CATEGORIES}
                tags={TAGS}
                shippingOrigins={regionalOrigins}
            />
        );

        const regionSelect = screen.getByLabelText('منطقه ارسال');
        const originSelect = screen.getByLabelText(/مبدأ ارسال/);

        // Edit mode preserves existing origin and selects its region
        expect(regionSelect).toHaveValue('west');
        expect(originSelect).toHaveValue('origin-tabriz');

        // Switching region clears previous origin without auto-selecting the first origin in the new region
        fireEvent.change(regionSelect, { target: { value: 'north' } });
        expect(regionSelect).toHaveValue('north');
        expect(originSelect).toHaveValue('');

        const optionValues = Array.from(originSelect.querySelectorAll('option')).map((o) => o.value);
        expect(optionValues).toEqual(['', 'origin-ramsar', 'origin-rasht']);
    });

    it('keeps region dropdown hidden and has no default origin in local mode without regions', () => {
        render(<ProductForm shippingOrigins={SHIPPING_ORIGINS} />);
        expect(screen.queryByLabelText('منطقه ارسال')).not.toBeInTheDocument();
        expect(screen.getByLabelText(/مبدأ ارسال/)).toHaveValue('');
    });

    it('renders single high-quality WebP compression toggle and submits existing valid coverCrop', async () => {
        const crop = { x: 0, y: 21.88, width: 100, height: 56.25, imageId: 99 };
        render(
            <ProductForm
                product={{ ...EXISTING_PRODUCT, coverCrop: crop }}
                categories={CATEGORIES}
                tags={TAGS}
                shippingOrigins={SHIPPING_ORIGINS}
            />
        );

        const compressToggle = screen.getByLabelText(/کاهش حجم خودکار تصاویر/);
        expect(compressToggle).toBeChecked();
        expect(screen.getByText('کادر اختصاصی فعال')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' }));
        await waitFor(() => {
            expect(updateProduct).toHaveBeenCalledTimes(1);
        });

        const [, payload] = updateProduct.mock.calls[0];
        expect(payload.coverCrop).toEqual(crop);
    });

    it('sets clicked image as cover, updates image order, and resets stale coverCrop', async () => {
        const productWithTwoImages = {
            ...EXISTING_PRODUCT,
            images: [
                { id: 99, documentId: 'img-99', url: '/uploads/first.jpg', name: 'first.jpg' },
                { id: 100, documentId: 'img-100', url: '/uploads/second.jpg', name: 'second.jpg' },
            ],
            coverCrop: { x: 0, y: 20, width: 100, height: 56.25, imageId: 99 },
        };

        render(
            <ProductForm
                product={productWithTwoImages}
                categories={CATEGORIES}
                tags={TAGS}
                shippingOrigins={SHIPPING_ORIGINS}
            />
        );

        expect(screen.getByText('کادر اختصاصی فعال')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'انتخاب second.jpg به عنوان تصویر کاور اصلی' }));

        await waitFor(() => {
            expect(screen.queryByText('کادر اختصاصی فعال')).not.toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: 'ذخیره پیش‌نویس' }));
        await waitFor(() => {
            expect(updateProduct).toHaveBeenCalledTimes(1);
        });

        const [, payload] = updateProduct.mock.calls[0];
        expect(payload.images).toEqual([100, 99]);
        expect(payload.coverCrop).toBeNull();
    });
});
