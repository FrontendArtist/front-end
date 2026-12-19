import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import StatusMessage from '../StatusMessage';
import EmptyState from '@/components/ui/EmptyState/EmptyState';
import ServerErrorBlock from '@/components/ui/ServerErrorBlock/ServerErrorBlock';
import ListGuard from '@/components/ui/ListGuard/ListGuard';

const mockRefresh = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: mockRefresh,
  }),
}));

jest.mock('next/link', () => {
  return function MockLink({ href, children, className, ...props }) {
    return (
      <a href={href} className={className} {...props}>
        {children}
      </a>
    );
  };
});

describe('StatusMessage', () => {
  beforeEach(() => {
    mockRefresh.mockClear();
  });

  test('renders default empty state with status role', () => {
    render(<StatusMessage />);
    const container = screen.getByRole('status');
    expect(container).toBeInTheDocument();
    expect(container).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('موردی یافت نشد')).toBeInTheDocument();
  });

  test('renders error variant with alert role, title, description, and custom retry handler', () => {
    const onRetry = jest.fn();
    render(
      <StatusMessage
        variant="error"
        icon="wifi-off"
        title="ارتباط برقرار نشد"
        description="اختلال موقت در سرور"
        showRetry
        onRetry={onRetry}
      />
    );

    const container = screen.getByRole('alert');
    expect(container).toHaveAttribute('aria-live', 'assertive');
    expect(screen.getByText('ارتباط برقرار نشد')).toBeInTheDocument();
    expect(screen.getByText('اختلال موقت در سرور')).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: 'تلاش مجدد' });
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  test('renders action link, action button, and multiple actions', () => {
    const onClick = jest.fn();
    render(
      <StatusMessage
        icon="products"
        title="هیچ محصولی یافت نشد"
        hint="فیلترها را بررسی کنید"
        action={{ label: 'حذف فیلتر', onClick, variant: 'secondary' }}
        actions={[{ label: 'فروشگاه', href: '/products', variant: 'primary' }]}
      />
    );

    expect(screen.getByText('فیلترها را بررسی کنید')).toBeInTheDocument();

    const btn = screen.getByRole('button', { name: 'حذف فیلتر' });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    const link = screen.getByRole('link', { name: 'فروشگاه' });
    expect(link).toHaveAttribute('href', '/products');
  });

  test('supports custom ReactElement icon', () => {
    render(<StatusMessage icon={<span data-testid="custom-icon">★</span>} title="آیتم" />);
    expect(screen.getByTestId('custom-icon')).toBeInTheDocument();
  });

  test('EmptyState wrapper stays backward compatible', () => {
    render(
      <EmptyState
        title="پیامی وجود ندارد"
        description="هنوز پیامی ارسال نشده است"
        actionLabel="ارسال پیام"
        actionHref="/contact"
      />
    );
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'پیامی وجود ندارد' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ارسال پیام' })).toHaveAttribute('href', '/contact');
  });

  test('ServerErrorBlock wrapper renders alert and triggers onRetry', () => {
    const onRetry = jest.fn();
    render(<ServerErrorBlock message="خطای سرور" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('خطای سرور')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'تلاش مجدد' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test('ListGuard renders filtered and unfiltered states via StatusMessage', () => {
    const { rerender } = render(<ListGuard data={[]} entityName="خدمت" resetLink="/services" />);
    expect(screen.getByText('هنوز خدمتی ثبت نشده است')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'بازگشت به صفحه اصلی' })).toHaveAttribute('href', '/');

    rerender(<ListGuard data={[]} hasFilters entityName="محصول" resetLink="/products" />);
    expect(screen.getByText('هیچ محصولی با این مشخصات یافت نشد')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مشاهده همه' })).toHaveAttribute('href', '/products');
  });
});
