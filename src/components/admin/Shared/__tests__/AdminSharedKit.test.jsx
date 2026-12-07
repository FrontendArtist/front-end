import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Package, Plus } from 'lucide-react';
import AdminPage from '../AdminPage';
import AdminPageHeader from '../AdminPageHeader';
import AdminButton from '../AdminButton';
import AdminSearch from '../AdminSearch';
import AdminModal from '../AdminModal';
import AdminConfirmDialog from '../AdminConfirmDialog';
import { AdminTabs } from '../AdminTabs';
import { AdminErrorState, AdminEmptyState } from '../AdminStates';

describe('AdminSharedKit', () => {
    describe('AdminPage & AdminPageHeader', () => {
        it('renders h1, subtitle, count, back link, and actions', () => {
            render(
                <AdminPage variant="form">
                    <AdminPageHeader
                        icon={Package}
                        title="مدیریت محصولات"
                        subtitle="افزودن و ویرایش محصولات"
                        count="۱۲ مورد"
                        backHref="/admin"
                        actions={
                            <AdminButton variant="primary" icon={Plus}>
                                محصول جدید
                            </AdminButton>
                        }
                    />
                </AdminPage>
            );

            expect(screen.getByRole('heading', { level: 1, name: 'مدیریت محصولات' })).toBeInTheDocument();
            expect(screen.getByText('افزودن و ویرایش محصولات')).toBeInTheDocument();
            expect(screen.getByText('۱۲ مورد')).toBeInTheDocument();
            expect(screen.getByRole('link', { name: 'بازگشت' })).toHaveAttribute('href', '/admin');
            expect(screen.getByRole('button', { name: 'محصول جدید' })).toBeInTheDocument();
        });
    });

    describe('AdminButton', () => {
        it('renders variants, legacy aliases, href links, and loading state', () => {
            const onClick = jest.fn();
            render(
                <div>
                    <AdminButton variant="primary" onClick={onClick}>ثبت</AdminButton>
                    <AdminButton variant="success">تأیید</AdminButton>
                    <AdminButton variant="secondary">ویرایش</AdminButton>
                    <AdminButton variant="danger">حذف</AdminButton>
                    <AdminButton variant="icon" aria-label="عملیات" />
                    <AdminButton variant="edit">قدیمی</AdminButton>
                    <AdminButton variant="delete">حذف قدیمی</AdminButton>
                    <AdminButton variant="approve">تأیید قدیمی</AdminButton>
                    <AdminButton href="/admin/orders" variant="ghost">سفارش‌ها</AdminButton>
                    <AdminButton variant="primary" loading onClick={onClick}>در حال ثبت</AdminButton>
                </div>
            );

            fireEvent.click(screen.getByRole('button', { name: 'ثبت' }));
            expect(onClick).toHaveBeenCalledTimes(1);

            const loadingBtn = screen.getByRole('button', { name: 'در حال ثبت' });
            expect(loadingBtn).toBeDisabled();

            expect(screen.getByRole('link', { name: 'سفارش‌ها' })).toHaveAttribute('href', '/admin/orders');
            expect(screen.getByRole('button', { name: 'عملیات' })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'قدیمی' })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'حذف قدیمی' })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'تأیید قدیمی' })).toBeInTheDocument();
        });
    });

    describe('AdminSearch', () => {
        it('handles change, submit, and clear button', () => {
            const handleChange = jest.fn();
            const handleSubmit = jest.fn();
            const handleClear = jest.fn();

            const { rerender } = render(
                <AdminSearch
                    value=""
                    onChange={handleChange}
                    onSubmit={handleSubmit}
                    onClear={handleClear}
                    placeholder="جستجوی محصول..."
                />
            );

            const input = screen.getByPlaceholderText('جستجوی محصول...');
            fireEvent.change(input, { target: { value: 'کتاب' } });
            expect(handleChange).toHaveBeenCalled();

            fireEvent.submit(input.closest('form'));
            expect(handleSubmit).toHaveBeenCalledWith('');

            expect(screen.queryByRole('button', { name: 'پاک‌کردن جستجو' })).not.toBeInTheDocument();

            rerender(
                <AdminSearch
                    value="کتاب"
                    onChange={handleChange}
                    onSubmit={handleSubmit}
                    onClear={handleClear}
                    placeholder="جستجوی محصول..."
                />
            );

            fireEvent.click(screen.getByRole('button', { name: 'پاک‌کردن جستجو' }));
            expect(handleClear).toHaveBeenCalledTimes(1);
        });
    });

    describe('AdminModal & AdminConfirmDialog', () => {
        it('renders when open and closes on Escape and overlay click', () => {
            const onClose = jest.fn();
            render(
                <AdminModal isOpen onClose={onClose} title="عنوان مودال">
                    <p>محتوای مودال</p>
                </AdminModal>
            );

            const dialog = screen.getByRole('dialog');
            expect(dialog).toBeInTheDocument();
            expect(screen.getByRole('heading', { level: 2, name: 'عنوان مودال' })).toBeInTheDocument();

            fireEvent.keyDown(document, { key: 'Escape' });
            expect(onClose).toHaveBeenCalledTimes(1);

            fireEvent.mouseDown(dialog.parentElement);
            expect(onClose).toHaveBeenCalledTimes(2);
        });

        it('triggers onConfirm in AdminConfirmDialog', () => {
            const onConfirm = jest.fn();
            const onClose = jest.fn();
            render(
                <AdminConfirmDialog
                    isOpen
                    onClose={onClose}
                    onConfirm={onConfirm}
                    title="حذف آیتم"
                    message="آیا مطمئن هستید؟"
                    confirmLabel="بله، حذف شود"
                />
            );

            expect(screen.getByText('آیا مطمئن هستید؟')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'بله، حذف شود' }));
            expect(onConfirm).toHaveBeenCalledTimes(1);
        });
    });

    describe('AdminTabs', () => {
        it('switches tab on click and displays count', () => {
            const onChange = jest.fn();
            const tabs = [
                { id: 'all', label: 'همه', count: 12 },
                { id: 'pending', label: 'در انتظار', count: 3, hot: true },
            ];
            render(<AdminTabs tabs={tabs} activeTab="all" onChange={onChange} />);

            const allTab = screen.getByRole('tab', { name: /همه/ });
            const pendingTab = screen.getByRole('tab', { name: /در انتظار/ });

            expect(allTab).toHaveAttribute('aria-selected', 'true');
            expect(pendingTab).toHaveAttribute('aria-selected', 'false');
            expect(screen.getByText('3')).toBeInTheDocument();

            fireEvent.click(pendingTab);
            expect(onChange).toHaveBeenCalledWith('pending');
        });
    });

    describe('AdminStates', () => {
        it('renders AdminErrorState with retry callback and AdminEmptyState', () => {
            const onRetry = jest.fn();
            render(
                <div>
                    <AdminErrorState message="خطا در ارتباط با سرور" onRetry={onRetry} />
                    <AdminEmptyState title="داده‌ای موجود نیست" description="موردی پیدا نشد" />
                </div>
            );

            expect(screen.getByRole('alert')).toHaveTextContent('خطا در ارتباط با سرور');
            fireEvent.click(screen.getByRole('button', { name: 'تلاش دوباره' }));
            expect(onRetry).toHaveBeenCalledTimes(1);

            expect(screen.getByRole('heading', { level: 3, name: 'داده‌ای موجود نیست' })).toBeInTheDocument();
            expect(screen.getByText('موردی پیدا نشد')).toBeInTheDocument();
        });
    });
});
