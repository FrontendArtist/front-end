import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import CartShipmentControl from '../CartShipmentControl';

const CART = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

beforeEach(() => {
  global.fetch = jest.fn();
});

describe('CartShipmentControl (ساخت مرسوله در سطح سبد)', () => {
  it('سایز جعبه (boxTypeId) ۱ تا ۱۲ را رندر می‌کند و روش جمع‌آوری را نمی‌پرسد', () => {
    render(<CartShipmentControl cartId={CART} />);

    expect(screen.getByTestId('cart-shipment-control')).toBeInTheDocument();
    expect(screen.queryByTestId('collection-type-fieldset')).not.toBeInTheDocument();
    expect(screen.getByTestId('create-provider-shipment')).toHaveTextContent('ارسال با واسط پستی');

    const boxSelect = screen.getByTestId('box-type-select');
    expect(boxSelect).toBeInTheDocument();
    expect(boxSelect).toHaveTextContent('پیش‌فرض (محاسبه خودکار بر اساس اقلام)');
    fireEvent.click(boxSelect);
    expect(screen.getByRole('option', { name: /پیش‌فرض/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /جعبه استاندارد 1\b/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /جعبه استاندارد 12\b/ })).toBeInTheDocument();
  });

  it('ساخت مرسوله با پیش‌فرض‌ها درخواست را به route سروری سبد می‌فرستد و با Shipped پیام موفق می‌دهد', async () => {
    const onShipmentCreated = jest.fn();
    render(<CartShipmentControl cartId={CART} onShipmentCreated={onShipmentCreated} />);

    const mockResponse = {
      cartId: CART,
      deliveryStatus: 'Shipped',
      trackingCode: 'IR-POST-999',
      trackingProvider: 'PostEx',
      providerParcelId: '1319906676294',
      outcome: 'Created',
    };

    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse,
    });

    fireEvent.click(screen.getByTestId('create-provider-shipment'));

    fireEvent.click(screen.getByRole('button', { name: 'ثبت در پستکس' }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(global.fetch).toHaveBeenCalledWith(
      `/api/admin/carts/${CART}/shipments`,
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'PostEx',
        }),
      })
    );

    expect(await screen.findByTestId('delivery-message-ok')).toHaveTextContent('مرسوله ثبت و وضعیت به «ارسال‌شده» تغییر کرد.');
    expect(onShipmentCreated).toHaveBeenCalledWith(mockResponse);
  });

  it('اورراید اختیاری boxTypeId را به بدنهٔ درخواست اضافه می‌کند', async () => {
    const onShipmentCreated = jest.fn();
    render(<CartShipmentControl cartId={CART} onShipmentCreated={onShipmentCreated} />);

    fireEvent.click(screen.getByTestId('box-type-select'));
    fireEvent.click(screen.getByRole('option', { name: /جعبه استاندارد 5\b/ }));

    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        cartId: CART,
        deliveryStatus: 'Shipped',
        providerParcelId: '1319906676294',
        outcome: 'Created',
      }),
    });

    fireEvent.click(screen.getByTestId('create-provider-shipment'));

    fireEvent.click(screen.getByRole('button', { name: 'ثبت در پستکس' }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(global.fetch).toHaveBeenCalledWith(
      `/api/admin/carts/${CART}/shipments`,
      expect.objectContaining({
        body: JSON.stringify({
          provider: 'PostEx',
          boxTypeId: 5,
        }),
      })
    );
  });

  it('در حالت AwaitingTrackingCode یا اخطار، پیام اخطار نمایش داده شده و رفرش سفارش صدا زده می‌شود', async () => {
    const onShipmentCreated = jest.fn();
    render(<CartShipmentControl cartId={CART} onShipmentCreated={onShipmentCreated} />);

    const mockResponse = {
      cartId: CART,
      deliveryStatus: 'Preparing',
      outcome: 'AwaitingTrackingCode',
      warning: 'کد پستی هنوز نیامده.',
      providerParcelId: '1319906676294',
    };

    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockResponse,
    });

    fireEvent.click(screen.getByTestId('create-provider-shipment'));

    fireEvent.click(screen.getByRole('button', { name: 'ثبت در پستکس' }));

    expect(await screen.findByTestId('delivery-message-alert')).toHaveTextContent('کد پستی هنوز نیامده.');
    expect(onShipmentCreated).toHaveBeenCalledWith(mockResponse);
  });

  it('خطای سرور (error pass-through) را در پیام خطا نمایش می‌دهد و رفرش را صدا نمی‌زند', async () => {
    const onShipmentCreated = jest.fn();
    render(<CartShipmentControl cartId={CART} onShipmentCreated={onShipmentCreated} />);

    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        error: 'هیچ قلم فیزیکی آماده برای ارسال یافت نشد.',
      }),
    });

    fireEvent.click(screen.getByTestId('create-provider-shipment'));

    fireEvent.click(screen.getByRole('button', { name: 'ثبت در پستکس' }));

    expect(await screen.findByTestId('delivery-message-alert')).toHaveTextContent('هیچ قلم فیزیکی آماده برای ارسال یافت نشد.');
    expect(onShipmentCreated).not.toHaveBeenCalled();
  });

  it('خطای ارتباط با سرور را مدیریت می‌کند', async () => {
    render(<CartShipmentControl cartId={CART} />);

    global.fetch.mockRejectedValueOnce(new Error('Network error'));
    fireEvent.click(screen.getByTestId('create-provider-shipment'));
    fireEvent.click(screen.getByRole('button', { name: 'ثبت در پستکس' }));

    expect(await screen.findByTestId('delivery-message-alert')).toHaveTextContent('خطا در ارتباط با سرور.');
  });

  it('در دیالوگ تأیید، خلاصه مرتب گیرنده، مقصد، تعداد اقلام، سایز جعبه و وزن کل را نشان می‌دهد', () => {
    render(
      <CartShipmentControl
        cartId={CART}
        shippingAddress={{ recipientName: 'مریم محمدی', province: 'تهران', city: 'تهران' }}
        itemCount={2}
        recommendedBoxLabel="جعبه استاندارد 3"
        totalWeightGrams={1850}
      />
    );

    fireEvent.click(screen.getByTestId('create-provider-shipment'));
    const summary = screen.getByTestId('postex-confirm-summary');
    expect(summary).toHaveTextContent('گیرنده');
    expect(summary).toHaveTextContent('مریم محمدی');
    expect(summary).toHaveTextContent('مقصد ارسال');
    expect(summary).toHaveTextContent('تهران، تهران');
    expect(summary).toHaveTextContent('تعداد اقلام');
    expect(summary).toHaveTextContent('۲ مورد');
    expect(summary).toHaveTextContent('جعبه استاندارد 3');
    expect(summary).toHaveTextContent('وزن کل مرسوله');
    expect(summary).toHaveTextContent('۱٬۸۵۰ گرم');
  });
});
