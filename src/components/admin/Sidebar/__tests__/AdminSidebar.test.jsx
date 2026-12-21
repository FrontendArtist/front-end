import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { PermissionsProvider } from '@/context/PermissionsContext';
import AdminSidebar from '../AdminSidebar';

let mockPath = '/admin/orders';
jest.mock('next/navigation', () => ({ usePathname: () => mockPath }));
jest.mock('next-auth/react', () => ({ signOut: jest.fn() }));
jest.mock('@/store/useCartStore', () => ({ useCartStore: { getState: () => ({ clearCart: jest.fn() }) } }));

const renderWith = (permissions, props = {}) => render(
  <PermissionsProvider initialPermissions={permissions}>
    <AdminSidebar user={{ name: 'ادمین' }} {...props} />
  </PermissionsProvider>,
);

const ALL_FINANCE = ['Purchases.View', 'Reports.Financial.View', 'Noor.Withdraw', 'TopUp.Review'];

describe('AdminSidebar orders and finance menus', () => {
  afterEach(() => {
    mockPath = '/admin/orders';
  });

  test('orders keeps fulfillment links; finance is a separate group', () => {
    renderWith(ALL_FINANCE);
    const orders = screen.getByRole('list', { name: 'زیرمنوی سفارش‌ها' });
    expect(within(orders).getByRole('link', { name: 'سفارش‌های قدیمی' })).toHaveAttribute('href', '/admin/orders/legacy');
    expect(within(orders).getByRole('link', { name: 'رسیدگی پرداخت‌ها' })).toHaveAttribute('href', '/admin/gateway-reviews');
    expect(within(orders).queryByRole('link', { name: 'تسویه مالی' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ثبت دستی' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مالی' })).toHaveAttribute('href', '/admin/reports/sales-profit');
  });

  test('profit, settlement and withdrawal sit under finance', () => {
    mockPath = '/admin/orders/settlements';
    renderWith(ALL_FINANCE);
    const finance = screen.getByRole('list', { name: 'زیرمنوی مالی' });
    expect(within(finance).getByRole('link', { name: 'گزارش سود فروش' })).toHaveAttribute('href', '/admin/reports/sales-profit');
    expect(within(finance).getByRole('link', { name: 'تسویه مالی' })).toHaveAttribute('href', '/admin/orders/settlements');
    expect(within(finance).getByRole('link', { name: 'خروج نور' })).toHaveAttribute('href', '/admin/noor-withdrawals');
    expect(screen.queryByRole('list', { name: 'زیرمنوی سفارش‌ها' })).not.toBeInTheDocument();
  });

  test('without Purchases.View settlement is hidden and orders stays', () => {
    renderWith([]);
    expect(screen.queryByRole('link', { name: 'تسویه مالی' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'مالی' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'سفارش‌ها' })).toBeInTheDocument();
  });

  test('finance opens the first allowed page when profit report is forbidden', () => {
    mockPath = '/admin/noor-withdrawals';
    renderWith(['Noor.Withdraw']);
    expect(screen.getByRole('link', { name: 'مالی' })).toHaveAttribute('href', '/admin/noor-withdrawals');
    expect(screen.queryByRole('link', { name: 'گزارش سود فروش' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'تسویه مالی' })).not.toBeInTheDocument();
  });

  test('only the active page is marked current', () => {
    mockPath = '/admin/orders/settlements';
    renderWith(['Purchases.View', 'Reports.Financial.View']);
    expect(screen.getByRole('link', { name: 'تسویه مالی' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'سفارش‌ها' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'مالی' })).not.toHaveAttribute('aria-current');
  });

  test('opening one submenu leaves the other open after navigation', () => {
    const view = renderWith(ALL_FINANCE);
    expect(screen.getByRole('list', { name: 'زیرمنوی سفارش‌ها' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'مالی' }));
    mockPath = '/admin/reports/sales-profit';
    view.rerender(
      <PermissionsProvider initialPermissions={ALL_FINANCE}>
        <AdminSidebar user={{ name: 'ادمین' }} />
      </PermissionsProvider>,
    );

    expect(screen.getByRole('list', { name: 'زیرمنوی سفارش‌ها' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'زیرمنوی مالی' })).toBeInTheDocument();
  });

  test('financial-only menu keeps gateway review under orders', () => {
    mockPath = '/admin/gateway-reviews';
    renderWith(['TopUp.Review'], { financialOnly: true });
    const orders = screen.getByRole('list', { name: 'زیرمنوی سفارش‌ها' });
    expect(within(orders).getByRole('link', { name: 'رسیدگی پرداخت‌ها' })).toBeInTheDocument();
    expect(within(orders).queryByRole('link', { name: 'سفارش‌های قدیمی' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'مالی' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'محصولات' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'دسته‌بندی‌ها' })).not.toBeInTheDocument();
  });

  test('categories and sort submenus appear under products and mark active route', () => {
    mockPath = '/admin/products';
    const view = renderWith([]);
    const productsMenu = screen.getByRole('list', { name: 'زیرمنوی محصولات' });
    expect(within(productsMenu).getByRole('link', { name: 'چیدمان محصولات' })).toHaveAttribute('href', '/admin/products/sort');
    expect(within(productsMenu).getByRole('link', { name: 'دسته‌بندی‌ها' })).toHaveAttribute('href', '/admin/categories');

    mockPath = '/admin/products/sort';
    view.rerender(
      <PermissionsProvider initialPermissions={[]}>
        <AdminSidebar user={{ name: 'ادمین' }} />
      </PermissionsProvider>,
    );
    expect(screen.getByRole('list', { name: 'زیرمنوی محصولات' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'چیدمان محصولات' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'محصولات' })).not.toHaveAttribute('aria-current');

    mockPath = '/admin/categories';
    view.rerender(
      <PermissionsProvider initialPermissions={[]}>
        <AdminSidebar user={{ name: 'ادمین' }} />
      </PermissionsProvider>,
    );
    expect(screen.getByRole('list', { name: 'زیرمنوی محصولات' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'دسته‌بندی‌ها' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'محصولات' })).not.toHaveAttribute('aria-current');
  });

  test('brand button toggles mobile sidebar open state', () => {
    renderWith([]);
    const toggleBtn = screen.getByRole('button', { name: 'باز کردن منوی ادمین' });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggleBtn);
    expect(screen.getByRole('button', { name: 'بستن منوی ادمین' })).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'بستن منوی ادمین' }));
    expect(screen.getByRole('button', { name: 'باز کردن منوی ادمین' })).toHaveAttribute('aria-expanded', 'false');
  });

  test('shipping link is shown only when Courses.Manage permission is present', () => {
    const view = renderWith([]);
    expect(screen.queryByRole('link', { name: 'مدیریت ارسال' })).not.toBeInTheDocument();

    mockPath = '/admin/shipping';
    view.rerender(
      <PermissionsProvider initialPermissions={['Courses.Manage']}>
        <AdminSidebar user={{ name: 'ادمین' }} />
      </PermissionsProvider>,
    );
    const shippingLink = screen.getByRole('link', { name: 'مدیریت ارسال' });
    expect(shippingLink).toHaveAttribute('href', '/admin/shipping');
    expect(shippingLink).toHaveAttribute('aria-current', 'page');
  });
});
