import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { PermissionsProvider } from '@/context/PermissionsContext';
import AdminSidebar from '../AdminSidebar';

let mockPath = '/admin/orders';
jest.mock('next/navigation', () => ({ usePathname: () => mockPath }));
jest.mock('next-auth/react', () => ({ signOut: jest.fn() }));
jest.mock('@/store/useCartStore', () => ({ useCartStore: { getState: () => ({ clearCart: jest.fn() }) } }));

const renderWith = (permissions) => render(
  <PermissionsProvider initialPermissions={permissions}>
    <AdminSidebar user={{ name: 'ادمین' }} />
  </PermissionsProvider>,
);

describe('AdminSidebar orders navigation', () => {
  test('orders has no settlements or legacy submenu items even with full permissions', () => {
    renderWith(['Purchases.View', 'Courses.Manage']);
    expect(screen.getByRole('link', { name: 'سفارش‌ها' })).toHaveAttribute('href', '/admin/orders');
    expect(screen.queryByRole('list', { name: 'زیرمنوی سفارش‌ها' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'تسویه و آرشیو' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'سفارش‌های قدیمی' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ثبت دستی' })).not.toBeInTheDocument();
  });

  test('orders link stays active across /admin/orders, /admin/orders/new, and /admin/orders/legacy', () => {
    for (const p of ['/admin/orders', '/admin/orders/new', '/admin/orders/legacy']) {
      mockPath = p;
      const { unmount } = renderWith(['Purchases.View']);
      expect(screen.getByRole('link', { name: 'سفارش‌ها' })).toHaveAttribute('aria-current', 'page');
      unmount();
    }
    mockPath = '/admin/orders';
  });
});
