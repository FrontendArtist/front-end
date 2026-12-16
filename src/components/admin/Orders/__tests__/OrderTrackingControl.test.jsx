import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import OrderTrackingControl from '../OrderTrackingControl';
import { OrderItemsList } from '../ByeMoneyOrderPanel';

jest.mock('../PhysicalDeliveryControl', () => ({ purchaseId }) => (
    <div data-testid="delivery-control">{purchaseId}</div>
));
jest.mock('@/components/physicalCancel/PhysicalCancelFlow', () => () => null);

const detail = {
    cartId: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
    items: [
        { title: 'کتاب', itemType: 'Product', quantity: 1, purchaseId: 'p1', physicalDeliveryStatus: 'Preparing', finalAmountInNoor: 10 },
        { title: 'دفتر', itemType: 'Product', quantity: 1, purchaseId: 'p2', physicalDeliveryStatus: 'Preparing', finalAmountInNoor: 8 },
    ],
};

beforeEach(() => {
    global.fetch = jest.fn();
});

describe('OrderTrackingControl', () => {
    it('برای چند قلم فقط یک فرم کد رهگیری نشان می‌دهد و همان کد را برای همه ثبت می‌کند', async () => {
        const onApplied = jest.fn();
        render(<OrderTrackingControl detail={detail} isPaid onApplied={onApplied} />);

        expect(screen.getAllByTestId('manual-tracking-box')).toHaveLength(1);
        fireEvent.change(screen.getByTestId('tracking-code-input'), { target: { value: 'IR-100' } });

        global.fetch.mockResolvedValue({
            ok: true,
            json: async () => ({ data: { deliveryStatus: 'Shipped', trackingCode: 'IR-100' } }),
        });
        fireEvent.click(screen.getByTestId('register-manual-tracking'));

        await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2));
        expect(global.fetch).toHaveBeenNthCalledWith(
            1,
            '/api/admin/physical-purchases/p1/delivery-status',
            expect.objectContaining({
                method: 'PUT',
                body: JSON.stringify({ status: 'Shipped', trackingCode: 'IR-100', trackingProvider: 'Manual' }),
            })
        );
        expect(global.fetch).toHaveBeenNthCalledWith(
            2,
            '/api/admin/physical-purchases/p2/delivery-status',
            expect.objectContaining({
                method: 'PUT',
                body: JSON.stringify({ status: 'Shipped', trackingCode: 'IR-100', trackingProvider: 'Manual' }),
            })
        );
        expect(onApplied).toHaveBeenCalled();
    });

    it('هزینهٔ ارسال دستی چند قلم را بعد از ثبت رهگیری فقط یک‌بار روی سبد ذخیره می‌کند', async () => {
        const onApplied = jest.fn();
        global.fetch.mockResolvedValue({ ok: true, json: async () => ({ data: {} }) });
        render(<OrderTrackingControl detail={detail} isPaid onApplied={onApplied} />);

        fireEvent.change(screen.getByLabelText('کد رهگیری سفارش'), { target: { value: 'IR-100' } });
        fireEvent.change(screen.getByLabelText(/هزینهٔ واقعی پست/), { target: { value: '۸۵٬۰۰۰' } });
        fireEvent.click(screen.getByTestId('register-manual-tracking'));

        await waitFor(() => expect(onApplied).toHaveBeenCalled());
        expect(global.fetch).toHaveBeenCalledTimes(3);
        expect(global.fetch).toHaveBeenNthCalledWith(
            3, `/api/admin/carts/${detail.cartId}/manual-carrier-cost`,
            expect.objectContaining({
                method: 'PUT',
                body: JSON.stringify({ actualCarrierCostInToman: 85000 }),
            })
        );
    });

    it('پس از تحویل هزینه را بدون تغییر رهگیری و با پذیرش صفر ذخیره می‌کند', async () => {
        const deliveredDetail = {
            ...detail,
            actualCarrierCostIrr: 850000,
            items: detail.items.map((item) => ({
                ...item, physicalDeliveryStatus: 'Delivered', trackingCode: 'IR-100', trackingProvider: 'Manual',
            })),
        };
        global.fetch.mockResolvedValue({ ok: true });
        render(<OrderTrackingControl detail={deliveredDetail} isPaid />);

        const input = screen.getByLabelText(/هزینهٔ واقعی پست/);
        expect(input).toHaveValue('۸۵٬۰۰۰');
        fireEvent.change(input, { target: { value: '۰' } });
        fireEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ هزینهٔ پست' }));

        expect(await screen.findByText('هزینهٔ پست ثبت شد.')).toBeInTheDocument();
        expect(global.fetch).toHaveBeenCalledTimes(1);
        expect(global.fetch).toHaveBeenCalledWith(
            `/api/admin/carts/${detail.cartId}/manual-carrier-cost`,
            expect.objectContaining({ body: JSON.stringify({ actualCarrierCostInToman: 0 }) })
        );
    });

    it.each([false, true])('در حال ارسال یک دکمه برای ذخیرهٔ فرم دارد (تغییر رهگیری: %s)', async (changeTracking) => {
        const shippedDetail = {
            ...detail,
            items: [{
                ...detail.items[0], physicalDeliveryStatus: 'Shipped', trackingCode: 'IR-100', trackingProvider: 'Manual',
            }],
        };
        global.fetch.mockResolvedValue({ ok: true, json: async () => ({ data: {} }) });
        render(<OrderTrackingControl detail={shippedDetail} isPaid />);

        expect(screen.getAllByRole('button')).toHaveLength(1);
        fireEvent.change(screen.getByLabelText(/هزینهٔ واقعی پست/), { target: { value: '۸۵٬۰۰۰' } });
        if (changeTracking) {
            fireEvent.change(screen.getByLabelText('کد رهگیری سفارش'), { target: { value: 'IR-200' } });
        }
        fireEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ اطلاعات ارسال' }));

        const message = await screen.findByRole('status');
        expect(message).toHaveTextContent(changeTracking ? 'کد رهگیری و هزینهٔ پست ثبت شد.' : 'هزینهٔ پست ثبت شد.');
        expect(global.fetch).toHaveBeenCalledTimes(changeTracking ? 2 : 1);
        if (changeTracking) {
            expect(global.fetch).toHaveBeenNthCalledWith(
                1, '/api/admin/physical-purchases/p1/delivery-status',
                expect.objectContaining({ body: JSON.stringify({ status: 'Shipped', trackingCode: 'IR-200' }) })
            );
        }
        expect(global.fetch).toHaveBeenLastCalledWith(
            `/api/admin/carts/${detail.cartId}/manual-carrier-cost`,
            expect.objectContaining({ body: JSON.stringify({ actualCarrierCostInToman: 85000 }) })
        );
    });

    it('هنگام انتخاب واسط پستی برای فیلد شناسهٔ ارجاع مرسوله برچسب واضح نشان می‌دهد', () => {
        const shippedDetail = {
            cartId: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
            items: [
                {
                    title: 'کتاب',
                    itemType: 'Product',
                    quantity: 1,
                    purchaseId: 'p1',
                    physicalDeliveryStatus: 'Shipped',
                    trackingCode: '9820920722222',
                    trackingProvider: 'PostEx',
                    providerParcelId: '9820920722222',
                    finalAmountInNoor: 10,
                },
            ],
        };
        render(<OrderTrackingControl detail={shippedDetail} isPaid />);

        expect(screen.getByLabelText('کد رهگیری سفارش')).toHaveValue('9820920722222');
        const referenceInput = screen.getByLabelText('شناسهٔ ارجاع مرسوله نزد واسط پستی');
        expect(referenceInput).toBeInTheDocument();
        expect(referenceInput).toHaveValue('9820920722222');
        expect(screen.queryByLabelText(/هزینهٔ واقعی پست/)).not.toBeInTheDocument();
        expect(screen.getByTestId('save-tracking-code')).toHaveTextContent('ذخیرهٔ اطلاعات رهگیری');
    });
});

describe('OrderItemsList', () => {
    it('دکمهٔ ارسال با واسط پستی و کد رهگیری را یک‌بار برای کل سفارش نشان می‌دهد', () => {
        render(
            <OrderItemsList
                detail={detail}
                isPaid
                onReload={() => {}}
                onItemStatus={() => {}}
            />
        );

        expect(screen.getAllByTestId('create-provider-shipment')).toHaveLength(1);
        expect(screen.getByTestId('create-provider-shipment')).toHaveTextContent('ارسال با واسط پستی');
        expect(screen.getAllByTestId('manual-tracking-box')).toHaveLength(1);
        expect(screen.getAllByTestId('order-delivery-status')).toHaveLength(1);
        expect(screen.queryByTestId('delivery-control')).not.toBeInTheDocument();
    });
});
