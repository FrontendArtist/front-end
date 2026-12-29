import React from 'react';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProductGallery from '../ProductGallery/ProductGallery';
import ProductAddToCart from '../ProductAddToCart/ProductAddToCart';
import ProductCard from '@/components/cards/ProductCard/ProductCard';
import ProductPurchaseBox from '@/modules/products/ProductDetails/ProductPurchaseBox';
import { useCartStore } from '@/store/useCartStore';
import { GUEST_CART_KEY } from '@/lib/cartSyncMerge';

jest.mock('next/image', () => {
  return function MockImage({ src, alt, className }) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt || ''} className={className} />;
  };
});

jest.mock('next/link', () => {
  return function MockLink({ href, children, ...rest }) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  };
});

jest.mock('@/hooks/useAccountOrders', () => ({
  useAccountOrderItems: jest.fn(() => []),
}));

jest.mock('@/lib/client/productAvailability', () => ({
  checkProductAvailability: jest.fn(),
}));

const { useAccountOrderItems } = require('@/hooks/useAccountOrders');
const { checkProductAvailability } = require('@/lib/client/productAvailability');

function seedGuestCart(items = []) {
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  useCartStore.setState({ items, userId: null, hydratedUserId: null,
    pendingCartSync: false, pendingBaseItems: null, needsServerRebase: false,
    pendingPurchaseLines: [], cartWriteInFlight: null, deferredServerCart: null, appliedCoupon: null });
}

beforeEach(() => seedGuestCart());
afterEach(async () => { await act(async () => {}); });

describe.each([
  ['ProductCard', ProductCard],
  ['ProductAddToCart', ProductAddToCart],
])('کنترل تعداد سبد در %s', (_name, ProductComponent) => {
  test.each([
    ['تفاوت نوع شناسه', { id: '25' }],
    ['تطابق شناسهٔ پایدار', { id: 49, documentId: 'doc-25' }],
  ])('%s، تغییر تعداد و حذف روی ردیف موجود انجام می‌شود', async (_case, identity) => {
    const product = { id: 25, documentId: 'doc-25', slug: 'sample-book', title: 'کتاب نمونه', price: 100, stock: 5, isAvailable: true };
    seedGuestCart([{ ...identity, type: 'product', quantity: 1 }]);
    checkProductAvailability.mockResolvedValue({ available: true, stock: 5, isAvailable: true, fallback: false });

    render(<ProductComponent product={product} />);
    expect(screen.queryByRole('button', { name: 'افزودن کتاب نمونه به سبد خرید' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'افزایش تعداد' }));
    await waitFor(() => expect(useCartStore.getState().items).toEqual([{ ...identity, type: 'product', quantity: 2 }]));
    fireEvent.click(screen.getByRole('button', { name: 'کاهش تعداد' }));
    expect(useCartStore.getState().items[0].quantity).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'حذف از سبد خرید' }));
    expect(useCartStore.getState().items).toEqual([]);
    expect(screen.getByRole('button', { name: 'افزودن کتاب نمونه به سبد خرید' })).toBeInTheDocument();
  });
});

describe('ProductGallery', () => {
  test('renders refined placeholder when images are empty or placeholders, and switches cleanly to real images without hook errors', () => {
    const { rerender } = render(
      <ProductGallery images={[{ url: '/images/forempties2.png' }]} productTitle="کتاب تست" />
    );

    expect(screen.getByText('تصویر محصول ثبت نشده است')).toBeInTheDocument();

    rerender(
      <ProductGallery
        images={[
          { url: 'https://cdn.example.com/1.jpg', alt: 'تصویر اول' },
          { url: 'https://cdn.example.com/2.jpg', alt: 'تصویر دوم' },
        ]}
        productTitle="کتاب تست"
      />
    );

    expect(screen.getAllByAltText('تصویر اول').length).toBeGreaterThanOrEqual(1);
    const thumb2 = screen.getByRole('button', { name: 'نمایش تصویر 2' });
    expect(thumb2).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(thumb2);
    expect(thumb2).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByAltText('تصویر دوم').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: 'بزرگ‌نمایی تصویر محصول' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'بستن بزرگ‌نمایی' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('ProductAddToCart', () => {
  beforeEach(() => {
    useCartStore.setState({ items: [] });
    jest.clearAllMocks();
  });

  test('handles null product safely and renders out-of-stock button when unavailable', () => {
    const { rerender, container } = render(<ProductAddToCart product={null} />);
    expect(container).toBeEmptyDOMElement();

    rerender(
      <ProductAddToCart
        product={{
          id: 10,
          documentId: 'doc-10',
          slug: 'out-of-stock-item',
          title: 'کتاب تمام‌شده',
          price: { toman: 100000 },
          stock: 0,
          isAvailable: false,
          categories: [],
        }}
      />
    );

    const outBtn = screen.getByRole('button', { name: 'محصول ناموجود است' });
    expect(outBtn).toBeDisabled();
    expect(outBtn).toHaveTextContent('ناموجود در انبار');
  });

  test('adds item to cart, propagates live availability, and shows Persian quantity + view cart link', async () => {
    checkProductAvailability.mockResolvedValue({
      available: true,
      stock: 3,
      isAvailable: true,
      fallback: false,
    });

    const onAvailabilityChange = jest.fn();

    render(
      <ProductAddToCart
        product={{
          id: 25,
          documentId: 'doc-25',
          slug: 'sample-book',
          title: 'کتاب نمونه',
          price: { toman: 500000, original: 500000 },
          stock: 5,
          isAvailable: true,
          categories: [],
        }}
        onAvailabilityChange={onAvailabilityChange}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'افزودن کتاب نمونه به سبد خرید' }));

    await waitFor(() => {
      expect(onAvailabilityChange).toHaveBeenCalledWith({
        stock: 3,
        isAvailable: true,
      });
    });

    expect(screen.getByText('۱')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /سبد خرید/ })).toHaveAttribute('href', '/cart');
  });

  test('switches variants in ProductPurchaseBox, updates price/stock, and adds 1kg & 2kg as separate cart items', async () => {
    const v1 = '11111111-1111-4111-8111-111111111111';
    const v2 = '22222222-2222-4222-8222-222222222222';
    checkProductAvailability
      .mockResolvedValueOnce({ available: true, stock: 5, isAvailable: true, fallback: false })
      .mockResolvedValueOnce({ available: true, stock: 2, isAvailable: true, fallback: false });

    const cheeseProduct = {
      id: 99,
      documentId: 'doc-cheese',
      slug: 'local-cheese',
      title: 'پنیر محلی',
      price: { noor: 100, toman: 100, original: 100 },
      priceNoor: 100,
      originalPrice: 100,
      discountPercent: 0,
      stock: 7,
      isAvailable: true,
      hasVariants: true,
      variantOptionLabel: 'وزن بسته‌بندی',
      variants: [
        {
          id: v1,
          integrationId: v1,
          title: '۱ کیلویی',
          price: { noor: 100, toman: 100, original: 100 },
          priceNoor: 100,
          originalPrice: 100,
          discountPercent: 0,
          stock: 5,
          isAvailable: true,
          isDefault: true,
        },
        {
          id: v2,
          integrationId: v2,
          title: '۲ کیلویی',
          price: { noor: 190, toman: 190, original: 190 },
          priceNoor: 190,
          originalPrice: 190,
          discountPercent: 0,
          stock: 2,
          isAvailable: true,
          isDefault: false,
        },
      ],
      categories: [],
    };

    render(<ProductPurchaseBox product={cheeseProduct} />);

    expect(screen.getByRole('radiogroup', { name: 'وزن بسته‌بندی' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '۱ کیلویی' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'افزودن پنیر محلی - ۱ کیلویی به سبد خرید' }));
    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(1);
    });
    expect(checkProductAvailability).toHaveBeenCalledWith({
      slug: 'local-cheese',
      documentId: 'doc-cheese',
      id: 99,
      variantId: v1,
    });

    fireEvent.click(screen.getByRole('radio', { name: '۲ کیلویی' }));
    expect(screen.getByRole('radio', { name: '۲ کیلویی' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'افزودن پنیر محلی - ۲ کیلویی به سبد خرید' }));
    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(2);
    });
    expect(checkProductAvailability).toHaveBeenLastCalledWith({
      slug: 'local-cheese',
      documentId: 'doc-cheese',
      id: 99,
      variantId: v2,
    });

    const items = useCartStore.getState().items;
    expect(items.map((i) => ({ id: i.id, variantId: i.variantId, documentId: i.documentId, title: i.title, price: i.price }))).toEqual([
      { id: v1, variantId: v1, documentId: 'doc-cheese', title: 'پنیر محلی - ۱ کیلویی', price: 100 },
      { id: v2, variantId: v2, documentId: 'doc-cheese', title: 'پنیر محلی - ۲ کیلویی', price: 190 },
    ]);
  });

  test('blocks only the variant that has a pending card-to-card order while leaving sibling variants purchasable', () => {
    const v1 = '11111111-1111-4111-8111-111111111111';
    const v2 = '22222222-2222-4222-8222-222222222222';
    useAccountOrderItems.mockReturnValue([
      {
        documentId: 'order-c2c-1',
        orderStatus: 'pending',
        paymentStatus: 'pending_payment',
        paymentMethod: 'card_to_card',
        items: [{ productId: 99, slug: 'local-cheese', variantId: v1 }],
      },
    ]);

    const cheeseProduct = {
      id: 99,
      documentId: 'doc-cheese',
      slug: 'local-cheese',
      title: 'پنیر محلی',
      price: { noor: 100, toman: 100, original: 100 },
      priceNoor: 100,
      originalPrice: 100,
      discountPercent: 0,
      stock: 7,
      isAvailable: true,
      hasVariants: true,
      variantOptionLabel: 'وزن بسته‌بندی',
      variants: [
        {
          id: v1,
          integrationId: v1,
          title: '۱ کیلویی',
          price: { noor: 100, toman: 100, original: 100 },
          priceNoor: 100,
          originalPrice: 100,
          discountPercent: 0,
          stock: 5,
          isAvailable: true,
          isDefault: true,
        },
        {
          id: v2,
          integrationId: v2,
          title: '۲ کیلویی',
          price: { noor: 190, toman: 190, original: 190 },
          priceNoor: 190,
          originalPrice: 190,
          discountPercent: 0,
          stock: 2,
          isAvailable: true,
          isDefault: false,
        },
      ],
      categories: [],
    };

    try {
      render(<ProductPurchaseBox product={cheeseProduct} />);
      // Default variant v1 is blocked by pending card-to-card order
      expect(screen.getByRole('link', { name: /تکمیل پرداخت|ارسال فیش/i })).toHaveAttribute('href', '/profile/orders/order-c2c-1');

      // Switching to sibling variant v2 shows active Add-to-Cart button
      fireEvent.click(screen.getByRole('radio', { name: '۲ کیلویی' }));
      expect(screen.getByRole('button', { name: 'افزودن پنیر محلی - ۲ کیلویی به سبد خرید' })).toBeInTheDocument();
    } finally {
      useAccountOrderItems.mockReturnValue([]);
    }
  });
});

describe('ProductCard coverCrop', () => {
  test('renders non-destructive crop canvas when coverCrop matches coverImageId and falls back on mismatch or null', () => {
    const baseProduct = {
      id: 30,
      documentId: 'doc-30',
      slug: 'cropped-product',
      title: 'محصول کراپ شده',
      price: 120,
      stock: 5,
      isAvailable: true,
      image: { url: 'https://cdn.example.com/square.jpg', alt: 'تصویر مربعی' },
      coverImageId: 55,
      coverCrop: { x: 10, y: 20, width: 80, height: 45, imageId: 55 },
    };

    const { rerender } = render(<ProductCard product={baseProduct} />);
    const cropEl = screen.getByTestId('product-cover-crop');
    expect(cropEl).toHaveStyle({
      width: '125.0000%',
      height: '222.2222%',
      left: '-12.5000%',
      top: '-44.4444%',
    });

    // Mismatched coverImageId falls back to uncropped image
    rerender(<ProductCard product={{ ...baseProduct, coverImageId: 99 }} />);
    expect(screen.queryByTestId('product-cover-crop')).not.toBeInTheDocument();

    // Null coverCrop falls back to uncropped image
    rerender(<ProductCard product={{ ...baseProduct, coverCrop: null }} />);
    expect(screen.queryByTestId('product-cover-crop')).not.toBeInTheDocument();
  });
});
