/** @jest-environment node */
import { POST } from './route';
import { getServerSession } from 'next-auth';
jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => ({ paymentAuthOptions: {} }));
jest.mock('@/lib/api', () => ({ STRAPI_API_URL: 'http://strapi' }));
jest.mock('@/lib/byeMoneySync', () => ({ BYEMONEY_API_URL: 'http://byemoney' }));
beforeEach(() => {
    getServerSession.mockResolvedValue({ user: { jwt: 'signed-user-jwt' } });
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ priceInNoor: 189 }) });
});
const request = body => new Request('http://site/api/course-carts/preview', { method: 'POST', body: JSON.stringify(body) });
test('فقط انتخاب و کوپن با توکن نشست به استرپی ارسال می‌شود', async () => {
    const result = await POST(request({ externalCourseIds: ['one'], couponCode: 'ALL10', buyerExternalUserId: 'other', priceInNoor: 1 }));
    expect(await result.json()).toEqual({ priceInNoor: 189 });
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('http://strapi/api/course-carts/preview');
    expect(options.headers.Authorization).toBe('Bearer signed-user-jwt');
    expect(JSON.parse(options.body)).toEqual({ externalCourseIds: ['one'], couponCode: 'ALL10' });
    expect(result.headers.get('Cache-Control')).toBe('no-store');
});
test('نشست نامعتبر پیش از ارتباط با استرپی رد می‌شود', async () => {
    getServerSession.mockResolvedValue(null);
    expect((await POST(request({}))).status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
});
test('نام حامل در خطا و برچسب ارسال به خریدار نمی‌رسد', async () => {
    fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ priceInNoor: 10, shippingRuleLabel: 'برآورد پستکس' }),
    });
    const ok = await POST(request({ externalCourseIds: ['one'] }));
    expect((await ok.json()).shippingRuleLabel).toBe('برآورد هزینه ارسال');

    fetch.mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ error: 'برآورد هزینهٔ ارسال از پستکس ممکن نیست.' }),
    });
    const failed = await POST(request({ externalCourseIds: ['one'] }));
    expect(failed.status).toBe(409);
    expect((await failed.json()).error).toBe('محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست. لطفاً کمی بعد دوباره تلاش کنید.');
});
test('خطای قرارداد و قطع سرویس به موفقیت تبدیل نمی‌شوند', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: 'کوپن معتبر نیست.' }) });
    expect((await POST(request({ externalCourseIds: ['one'] }))).status).toBe(400);
    fetch.mockRejectedValueOnce(new Error('offline'));
    expect((await POST(request({ externalCourseIds: ['one'] }))).status).toBe(503);
});

test('پیش‌نمایش فیزیکی تک‌مبدأ فقط مبلغ و اقلام بای‌مانی را نمایش می‌دهد', async () => {
    const totals = { originalTotalInNoor: 100, itemDiscountInNoor: 10, couponDiscountInNoor: 5, shippingAmountInNoor: 20, priceInNoor: 105 };
    const item = { externalId: 'p1', type: 'product', quantity: 1, basePriceInNoor: 100, priceInNoor: 85 };
    fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({
        route: 'Cart', quote: { couponCode: 'OFF', addressVersion: 'a1', totals, groups: [
            { shippingOriginId: 'o1', shippingOriginLabel: 'تبریز', shippingRuleLabel: 'برآورد پستکس', items: [item], totals },
        ] },
    }) });
    const response = await POST(request({ items: [{ type: 'product', externalId: 'p1', quantity: 1 }], couponCode: 'OFF', priceInNoor: 1 }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ...totals, couponCode: 'OFF', addressVersion: 'a1', shippingOriginId: 'o1', shippingOriginLabel: 'تبریز', shippingRuleLabel: 'برآورد هزینه ارسال', items: [item] });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('http://byemoney/api/checkout-batches/preview');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ items: [{ type: 'product', externalId: 'p1', quantity: 1 }], couponCode: 'OFF' });
});

test('پیش‌نمایش فیزیکی هنگام اختلال به قیمت استرپی برنمی‌گردد', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ code: 'SHIPPING_FALLBACK_UNAVAILABLE', error: 'internal' }) });
    const response = await POST(request({ items: [{ type: 'product', externalId: 'p1', quantity: 1 }] }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'SHIPPING_FALLBACK_UNAVAILABLE', error: expect.stringContaining('محاسبهٔ هزینهٔ ارسال') });
    expect(fetch).toHaveBeenCalledTimes(1);
});

test('لاگ [PREVIEW_SHIPPING_CONFLICT] پیام خام و reason استرپی را پیش از پاک‌سازی ثبت می‌کند و reason را برمی‌گرداند', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    fetch.mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({
            error: 'جزئیات داخلی تنظیمات ارسال پستکس',
            reason: 'SHIPPING_CONFIG_ERROR',
        }),
    });
    const res = await POST(request({ externalCourseIds: ['one'] }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body).toEqual({
        error: 'محاسبهٔ هزینهٔ ارسال این سبد ممکن نیست. لطفاً کمی بعد دوباره تلاش کنید.',
        reason: 'SHIPPING_CONFIG_ERROR',
    });
    expect(errorSpy).toHaveBeenCalledWith(
        '[PREVIEW_SHIPPING_CONFLICT]',
        409,
        { reason: 'SHIPPING_CONFIG_ERROR', message: 'جزئیات داخلی تنظیمات ارسال پستکس' },
    );
    errorSpy.mockRestore();
});
