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

it('وزن واقعی را با ارقام فارسی در پنجره تأیید ثبت می‌کند', async () => {
  const suggestion = { boxTypeId: 6, totalWeightGrams: 750, itemsVersion: 'A'.repeat(64), lengthCm: 20, widthCm: 15, heightCm: 20 };
  render(<CartShipmentControl cartId={CART} suggestion={suggestion} />);
  expect(screen.queryByLabelText('وزن کل با بسته‌بندی (گرم)')).not.toBeInTheDocument();
  fireEvent.click(screen.getByTestId('create-provider-shipment'));
  const weight = screen.getByLabelText('وزن کل با بسته‌بندی (گرم)');
  expect(weight).toHaveValue('750');
  fireEvent.change(weight, { target: { value: '۰' } });
  expect(screen.getByRole('button', { name: 'ثبت در پستکس' })).toBeDisabled();
  fireEvent.change(weight, { target: { value: '۱۲۵۰' } });
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ deliveryStatus: 'Shipped' }) });
  fireEvent.click(screen.getByRole('button', { name: 'ثبت در پستکس' }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
    provider: 'PostEx', boxTypeId: 6, totalWeightGrams: 1250, itemsVersion: suggestion.itemsVersion,
  });
});

it('تغییر جعبه و وزن را مستقل نگه می‌دارد و پیشنهاد را بازمی‌گرداند', () => {
  const suggestion = { boxTypeId: 6, totalWeightGrams: 750, itemsVersion: 'A'.repeat(64) };
  render(<CartShipmentControl cartId={CART} suggestion={suggestion} />);
  fireEvent.click(screen.getByTestId('create-provider-shipment'));
  fireEvent.click(screen.getByRole('button', { name: 'سایز جعبه' }));
  fireEvent.click(screen.getByRole('option', { name: 'جعبه استاندارد 8' }));
  const weight = screen.getByLabelText('وزن کل با بسته‌بندی (گرم)');
  expect(weight).toHaveValue('750');
  fireEvent.change(weight, { target: { value: '1250' } });
  fireEvent.click(screen.getByRole('button', { name: 'بازگردانی پیشنهاد سیستم' }));
  expect(weight).toHaveValue('750');
  expect(screen.getByRole('button', { name: 'سایز جعبه' })).toHaveTextContent('جعبه استاندارد 6');
});

it('مشخصات درخواست نامعلوم در تلاش مجدد قابل اصلاح نیست', () => {
  const suggestion = { boxTypeId: 6, totalWeightGrams: 750, itemsVersion: 'A'.repeat(64) };
  const selection = { boxTypeId: 8, totalWeightGrams: 1250, itemsVersion: suggestion.itemsVersion, state: 'Pending' };
  render(<CartShipmentControl cartId={CART} suggestion={suggestion} selection={selection} />);
  fireEvent.click(screen.getByTestId('create-provider-shipment'));
  expect(screen.getByLabelText('وزن کل با بسته‌بندی (گرم)')).toBeDisabled();
  expect(screen.getByLabelText('وزن کل با بسته‌بندی (گرم)')).toHaveValue('1250');
  expect(screen.queryByRole('button', { name: 'بازگردانی پیشنهاد سیستم' })).not.toBeInTheDocument();
});

it('با تغییر اقلام پس از درخواست نامعلوم، ثبت مجدد را مسدود می‌کند', () => {
  render(<CartShipmentControl cartId={CART}
    suggestion={{ boxTypeId: 5, totalWeightGrams: 500, itemsVersion: 'B'.repeat(64) }}
    selection={{ boxTypeId: 6, totalWeightGrams: 1250, itemsVersion: 'A'.repeat(64), state: 'Pending' }} />);
  expect(screen.getByTestId('create-provider-shipment')).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent('اقلام پس از درخواست قبلی تغییر کرده‌اند');
});
