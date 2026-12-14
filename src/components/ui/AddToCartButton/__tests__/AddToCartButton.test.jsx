import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import AddToCartButton from '../AddToCartButton';
import { useCartStore } from '@/store/useCartStore';
import { useOrdersStore } from '@/store/useOrdersStore';

let mockSession = null;
jest.mock('next-auth/react', () => ({
  useSession: () => ({ data: mockSession, status: mockSession ? 'authenticated' : 'unauthenticated' }),
}));

describe('کامپوننت AddToCartButton - مسدودسازی خرید مجدد و نمایش وضعیت مالکیت', () => {
  const course = {
    id: 50,
    documentId: 'course-doc-50',
    slug: 'react-mastery',
    title: 'دوره جامع ری‌اکت',
    price: 250000,
    image: '/images/react.png',
  };

  beforeEach(() => {
    mockSession = null;
    useCartStore.setState({ items: [] });
    useOrdersStore.getState().setOrdersUser(null);
  });

  test('کاربر غیر مالک دکمه "افزودن به سبد خرید" را می‌بیند و کلیک روی آن دوره را به سبد اضافه می‌کند', () => {
    render(<AddToCartButton course={course} />);

    const button = screen.getByRole('button', { name: /افزودن دوره جامع ری‌اکت به سبد خرید/i });
    expect(button).toBeTruthy();
    expect(button.textContent).toContain('افزودن به سبد خرید');

    fireEvent.click(button);

    const items = useCartStore.getState().items;
    expect(items.length).toBe(1);
    expect(items[0].slug).toBe('react-mastery');
    expect(items[0].id).toBe(50);
  });

  test('اگر دوره در سبد باشد، وضعیت "موجود در سبد خرید" و دکمه حذف سریع نمایش داده می‌شوند', () => {
    useCartStore.setState({
      items: [{ id: 50, slug: 'react-mastery', type: 'course', documentId: 'course-doc-50' }],
    });

    render(<AddToCartButton course={course} />);

    expect(screen.getByText('موجود در سبد خرید')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /افزودن دوره جامع ری‌اکت به سبد خرید/i })).toBeNull();
    const removeButton = screen.getByRole('button', { name: /حذف دوره جامع ری‌اکت از سبد خرید/i });
    expect(removeButton).toBeTruthy();

    fireEvent.click(removeButton);
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  test('اگر course.isPurchased مقدار true داشته باشد، دکمه "مشاهده دوره" نمایش داده شده و به صفحه دوره لینک دارد', () => {
    const purchasedCourse = { ...course, isPurchased: true };
    render(<AddToCartButton course={purchasedCourse} />);

    const link = screen.getByRole('link', { name: /مشاهده دوره دوره جامع ری‌اکت/i });
    expect(link).toBeTruthy();
    expect(link.textContent).toContain('مشاهده دوره');
    expect(link.getAttribute('href')).toBe('/courses/react-mastery');

    // کلیک روی مشاهده دوره نباید قلمی به سبد اضافه کند
    fireEvent.click(link);
    expect(useCartStore.getState().items.length).toBe(0);
  });

  test('اگر کاربر در سشن دارای این دوره باشد (session.user.courses)، دکمه "مشاهده دوره" نمایش داده می‌شود', () => {
    mockSession = {
      user: {
        id: 'usr-1',
        courses: [{ documentId: 'course-doc-50', slug: 'react-mastery' }],
      },
    };

    render(<AddToCartButton course={course} />);

    const link = screen.getByRole('link', { name: /مشاهده دوره دوره جامع ری‌اکت/i });
    expect(link).toBeTruthy();
    expect(link.textContent).toContain('مشاهده دوره');
    expect(link.getAttribute('href')).toBe('/courses/react-mastery');

    fireEvent.click(link);
    expect(useCartStore.getState().items.length).toBe(0);
  });

  test('اگر دوره در سفارش‌های پرداخت‌شده کاربر ثبت شده باشد، دکمه "مشاهده دوره" نمایش داده می‌شود', () => {
    mockSession = { user: { id: 'usr-2' } };
    useOrdersStore.getState().setOrdersUser('usr-2');
    useOrdersStore.setState({
      userId: 'usr-2',
      hasFetched: true,
      orders: [
        {
          id: 99,
          orderStatus: 'paid',
          paymentStatus: 'paid',
          items: [{ courseId: 50, slug: 'react-mastery', title: 'دوره جامع ری‌اکت' }],
        },
      ],
    });

    render(<AddToCartButton course={course} />);

    const link = screen.getByRole('link', { name: /مشاهده دوره دوره جامع ری‌اکت/i });
    expect(link).toBeTruthy();
    expect(link.textContent).toContain('مشاهده دوره');

    fireEvent.click(link);
    expect(useCartStore.getState().items.length).toBe(0);
  });

  test('اگر دوره دارای فروش فصلی باشد (isChaptered: true)، دکمه خرید یکجا با مبلغ کسر فصل‌ها رندر می‌شود', () => {
    const chapteredCourse = { ...course, isChaptered: true, originalPrice: 300000, alreadyPaidChaptersTotal: 100000 };
    render(<AddToCartButton course={chapteredCourse} buttonText="خرید یکجا دوره" customPrice={150000} />);

    const button = screen.getByRole('button', { name: /خرید یکجا دوره - دوره جامع ری‌اکت/i });
    expect(button).toBeTruthy();

    fireEvent.click(button);

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].isChaptered).toBe(true);
    expect(items[0].price).toBe(150000);
    expect(items[0].originalPrice).toBe(300000);
    expect(items[0].deductedAmount).toBe(100000);
  });
});

