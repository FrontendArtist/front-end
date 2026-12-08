import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { User, ShoppingBag } from 'lucide-react';
import AdminDrawer, {
    AdminDrawerCard,
    AdminDrawerField,
    AdminDrawerFields,
    AdminDrawerProfile,
} from '../AdminDrawer';

describe('AdminDrawer', () => {
    it('renders header, badges, tabs, and closes on Escape / backdrop / close button', () => {
        const onClose = jest.fn();
        const onTabChange = jest.fn();
        const onRefresh = jest.fn();

        render(
            <AdminDrawer
                isOpen
                onClose={onClose}
                eyebrow="جزئیات آزمایشی"
                title="عنوان کشو"
                onRefresh={onRefresh}
                badges={[{ key: 'active', label: 'فعال', variant: 'success' }]}
                tabs={[
                    { key: 'info', label: 'اطلاعات', icon: User },
                    { key: 'items', label: 'اقلام', icon: ShoppingBag, count: 3 },
                ]}
                activeTab="info"
                onTabChange={onTabChange}
            >
                <AdminDrawerProfile name="علی رضایی" subtitle="09120000000" />
                <AdminDrawerCard title="مشخصات">
                    <AdminDrawerFields>
                        <AdminDrawerField label="نام">علی</AdminDrawerField>
                    </AdminDrawerFields>
                </AdminDrawerCard>
            </AdminDrawer>
        );

        const dialog = screen.getByRole('dialog');
        expect(dialog).toBeInTheDocument();
        expect(screen.getByText('جزئیات آزمایشی')).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 2, name: 'عنوان کشو' })).toBeInTheDocument();
        expect(screen.getByText('فعال')).toBeInTheDocument();
        expect(screen.getByText('علی رضایی')).toBeInTheDocument();
        expect(screen.getByText('۳')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('tab', { name: /اقلام/ }));
        expect(onTabChange).toHaveBeenCalledWith('items');

        fireEvent.click(screen.getByRole('button', { name: 'تازه‌سازی' }));
        expect(onRefresh).toHaveBeenCalledTimes(1);

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);

        fireEvent.mouseDown(dialog.parentElement);
        expect(onClose).toHaveBeenCalledTimes(2);

        fireEvent.click(screen.getByRole('button', { name: 'بستن جزئیات' }));
        expect(onClose).toHaveBeenCalledTimes(3);
    });

    it('renders loading skeleton and error retry state', () => {
        const onRetry = jest.fn();
        const { rerender } = render(
            <AdminDrawer
                isOpen
                onClose={jest.fn()}
                title="کشو"
                loading
                loadingLabel="در حال دریافت"
            />
        );

        expect(screen.getByLabelText('در حال دریافت')).toHaveAttribute('aria-busy', 'true');

        rerender(
            <AdminDrawer
                isOpen
                onClose={jest.fn()}
                title="کشو"
                loading={false}
                error="خطا در دریافت"
                onRetry={onRetry}
            />
        );

        expect(screen.getByRole('alert')).toHaveTextContent('خطا در دریافت');
        fireEvent.click(screen.getByRole('button', { name: 'تلاش مجدد' }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });
});
