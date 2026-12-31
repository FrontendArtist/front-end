import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PostexResetControl, { canResetPostexShipment } from '../PostexResetControl';

const detail = {
    cartId: 'cart-1',
    items: [{
        itemType: 'Product',
        purchaseId: 'p-1',
        quantity: 1,
        cancelledQuantity: 0,
        physicalDeliveryStatus: 'Shipped',
        providerParcelId: 'parcel-1',
        trackingProvider: 'PostEx',
    }],
};

afterEach(() => jest.restoreAllMocks());

test('در حالت پیش‌فرض فرم بازنشانی بسته است و پس از بازکردن بدون تأیید عدم تحویل ارسال نمی‌شود', async () => {
    const onApplied = jest.fn();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 204 });
    render(<PostexResetControl detail={detail} isPaid onApplied={onApplied} />);

    expect(screen.queryByLabelText(/علت اصلاح ارسال/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('postex-reset-open'));

    const button = screen.getByRole('button', { name: /بازگشت به آماده‌سازی/ });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/علت اصلاح ارسال/), { target: { value: 'ثبت اشتباه' } });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /مرسوله به حمل‌کننده تحویل نشده/ }));
    fireEvent.click(button);

    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('reset'));
    expect(global.fetch).toHaveBeenCalledWith(
        '/api/admin/carts/cart-1/shipments/reset-postex',
        expect.objectContaining({
            body: JSON.stringify({
                parcelId: 'parcel-1',
                reason: 'ثبت اشتباه',
                neverHandedOver: true,
            }),
        })
    );
});

test('عدم احراز لغو، پیام خطا را نمایش می‌دهد و سفارش را به‌روز نمی‌کند', async () => {
    const onApplied = jest.fn();
    global.fetch = jest.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: 'لغو قطعی تأیید نشد' }),
    });
    render(<PostexResetControl detail={detail} isPaid onApplied={onApplied} />);

    fireEvent.click(screen.getByTestId('postex-reset-open'));
    fireEvent.change(screen.getByLabelText(/علت اصلاح ارسال/), { target: { value: 'ثبت اشتباه' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /مرسوله به حمل‌کننده تحویل نشده/ }));
    fireEvent.click(screen.getByRole('button', { name: /بازگشت به آماده‌سازی/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('لغو قطعی تأیید نشد');
    expect(onApplied).not.toHaveBeenCalled();
});

test('درخواست لغو در انتظار، شماره تیکت و تأیید عدم تحویل می‌خواهد', async () => {
    const onApplied = jest.fn();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 204 });
    render(<PostexResetControl detail={detail} isPaid onApplied={onApplied} />);
    fireEvent.click(screen.getByTestId('postex-reset-open'));
    fireEvent.change(screen.getByLabelText(/علت اصلاح ارسال/), { target: { value: 'ثبت اشتباه' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /لغو در انتظار تأیید/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /مرسوله به حمل‌کننده تحویل نشده/ }));
    const button = screen.getByRole('button', { name: /بازگشت به آماده‌سازی/ });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/شماره درخواست یا تیکت/), { target: { value: ' 1234 ' } });
    fireEvent.click(button);
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('reset'));
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/carts/cart-1/shipments/reset-postex',
        expect.objectContaining({ body: JSON.stringify({
            parcelId: 'parcel-1', reason: 'ثبت اشتباه', neverHandedOver: true, cancellationRequestNumber: '1234',
        }) }));
});

test('لغو و استرداد مستقل نمایش داده می‌شوند و استرداد قبل از تأیید قطعی قابل ثبت نیست', async () => {
    const onApplied = jest.fn();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 204 });
    render(<PostexResetControl isPaid onApplied={onApplied} detail={{
        ...detail,
        cancelledPostexShipment: {
            parcelId: 'parcel-1', statusCode: 11307,
            cancellationStatus: 'PendingCancellationConfirmation', cancellationRequestNumber: 'ticket-1',
        },
    }} />);
    expect(screen.getByText('در انتظار تأیید لغو پستکس')).toBeInTheDocument();
    expect(screen.getByText('در انتظار استرداد کرایه')).toBeInTheDocument();
    expect(screen.getByText('ticket-1')).toBeInTheDocument();
    expect(screen.queryByTestId('postex-refund-open')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /بررسی و ثبت تأیید نهایی لغو/ }));
    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('cancellation-confirmed'));
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/carts/cart-1/shipments/confirm-postex-cancellation',
        expect.objectContaining({ body: JSON.stringify({ parcelId: 'parcel-1' }) }));
});

test('مرسوله قبلی با پیام استقلال ارسال دستی، علت بازنشانی و فرم بازشونده استرداد نمایش داده می‌شود', async () => {
    const onApplied = jest.fn();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 204 });

    render(
        <PostexResetControl
            isPaid
            onApplied={onApplied}
            detail={{
                ...detail,
                cancelledPostexShipment: {
                    parcelId: 'parcel-1',
                    costIrr: 90000,
                    currency: 'IRR',
                    reason: 'سایز جعبه اشتباه بود',
                    resetAtUtc: '2026-12-30T10:00:00Z',
                },
            }}
        />
    );

    expect(screen.getByText('در انتظار استرداد کرایه')).toBeInTheDocument();
    expect(screen.getByText(/برای ارسال این سفارش منتظر استرداد کرایه نمانید/)).toBeInTheDocument();
    expect(screen.getByText('سایز جعبه اشتباه بود')).toBeInTheDocument();
    expect(screen.queryByLabelText(/مدرک استرداد کامل کرایه/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('postex-refund-open'));
    const submitBtn = screen.getByRole('button', { name: /ثبت تأیید استرداد کرایه/ });
    expect(submitBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/مدرک استرداد کامل کرایه/), { target: { value: 'تراکنش 12345' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(submitBtn);

    await waitFor(() => expect(onApplied).toHaveBeenCalledWith('refund-confirmed'));
    expect(global.fetch).toHaveBeenCalledWith(
        '/api/admin/carts/cart-1/shipments/confirm-postex-refund',
        expect.objectContaining({
            body: JSON.stringify({ evidence: 'تراکنش 12345' }),
        })
    );
});

test('پس از تأیید استرداد، کارت فقط‌خواندنی همراه مدرک استرداد نمایش داده می‌شود', () => {
    render(
        <PostexResetControl
            isPaid
            detail={{
                ...detail,
                cancelledPostexShipment: {
                    parcelId: 'parcel-1',
                    costIrr: 90000,
                    currency: 'IRR',
                    reason: 'ثبت اشتباه',
                    resetAtUtc: '2026-12-30T10:00:00Z',
                    refundConfirmedAtUtc: '2026-12-31T08:00:00Z',
                    refundEvidence: 'رسید استرداد کیف پول 7788',
                },
            }}
        />
    );

    expect(screen.getByText('استرداد کامل تأیید شده')).toBeInTheDocument();
    expect(screen.getByText('رسید استرداد کیف پول 7788')).toBeInTheDocument();
    expect(screen.queryByTestId('postex-refund-open')).not.toBeInTheDocument();
});

test('شرط نمایش بازنشانی با لغو جزئی ناسازگار و قلم لغوشده دارای مرسوله رد می‌شود', () => {
    expect(canResetPostexShipment(detail, true)).toBe('parcel-1');
    expect(canResetPostexShipment({
        cartId: 'cart-1',
        items: [{
            ...detail.items[0],
            quantity: 3,
            cancelledQuantity: 1,
            carrierParcelQuantity: 3,
        }],
    }, true)).toBeNull();
    expect(canResetPostexShipment({
        cartId: 'cart-1',
        items: [
            detail.items[0],
            {
                itemType: 'Product',
                purchaseId: 'p-2',
                quantity: 1,
                cancelledQuantity: 1,
                providerParcelId: 'parcel-1',
            },
        ],
    }, true)).toBeNull();
    expect(canResetPostexShipment({
        cartId: 'cart-1',
        items: [{
            ...detail.items[0],
            closedParcelRefundStatus: 'Refunded',
        }],
    }, true)).toBeNull();
});
