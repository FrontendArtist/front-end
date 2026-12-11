import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import ProductGallery from '../ProductGallery/ProductGallery';
import ProductAddToCart from '../ProductAddToCart/ProductAddToCart';
import { useCartStore } from '@/store/useCartStore';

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
  useAccountOrderItems: () => [],
}));

jest.mock('@/lib/client/productAvailability', () => ({
  checkProductAvailability: jest.fn(),
}));

const { checkProductAvailability } = require('@/lib/client/productAvailability');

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
    expect(screen.getByRole('link', { name: /مشاهده سبد خرید/ })).toHaveAttribute('href', '/cart');
  });
});
