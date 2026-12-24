/** @jest-environment node */
import { POST } from './route';
import { getServerSession } from 'next-auth/next';
import { recoverPaidOrderDelivery } from '@/lib/orderDeliveryRecovery';

jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => ({ authOptions: {} }));
jest.mock('@/lib/api', () => ({
    STRAPI_API_URL: 'http://strapi.test/api',
    getStrapiBaseUrl: () => 'http://strapi.test',
}));
jest.mock('next/server', () => ({
    NextResponse: { json: (body, init) => ({ body, status: init?.status || 200 }) },
}));

describe('recover-delivery server helper & admin route', () => {
    const originalFetch = global.fetch;
    const originalToken = process.env.STRAPI_API_TOKEN;
    const ctx = { params: Promise.resolve({ id: 'order-doc-1' }) };

    beforeEach(() => {
        process.env.STRAPI_API_TOKEN = 'secret-system-token';
        getServerSession.mockReset();
    });

    afterEach(() => {
        global.fetch = originalFetch;
        if (originalToken === undefined) delete process.env.STRAPI_API_TOKEN;
        else process.env.STRAPI_API_TOKEN = originalToken;
    });

    test('کاربر غیرادمین یا بدون نشست مجاز به بازیابی دسترسی نیست (401)', async () => {
        global.fetch = jest.fn();
        getServerSession.mockResolvedValue({ user: { jwt: 'user-jwt', role: { type: 'authenticated' } } });

        const res = await POST({}, ctx);

        expect(res.status).toBe(401);
        expect(global.fetch).not.toHaveBeenCalled();
    });

    test('بازیابی موفق سفارش paid توسط ادمین فقط با JWT ادمین انجام می‌شود (بدون توکن سیستمی)', async () => {
        getServerSession.mockResolvedValue({ user: { jwt: 'admin-jwt', role: { type: 'administrator' } } });
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            status: 200,
            json: async () => ({ success: true, orderId: 1, deliveryStatus: 'delivered', coursesConnected: 1 }),
        });

        const res = await POST({}, ctx);

        expect(res.status).toBe(200);
        expect(res.body.deliveryStatus).toBe('delivered');
        expect(global.fetch).toHaveBeenCalledWith(
            'http://strapi.test/api/orders/order-doc-1/recover-delivery',
            expect.objectContaining({
                method: 'POST',
                headers: expect.objectContaining({ Authorization: 'Bearer admin-jwt' }),
            })
        );
        expect(global.fetch.mock.calls[0][1].headers.Authorization).not.toContain('secret-system-token');
    });

    test('پاسخ 409 ORDER_NOT_PAID از بک‌اند به‌درستی بازگردانده می‌شود', async () => {
        getServerSession.mockResolvedValue({ user: { jwt: 'admin-jwt', role: { type: 'administrator' } } });
        global.fetch = jest.fn().mockResolvedValue({
            ok: false,
            status: 409,
            json: async () => ({
                success: false,
                code: 'ORDER_NOT_PAID',
                error: 'بازیابی تحویل فقط برای سفارش‌های پرداخت‌شده مجاز است.',
            }),
        });

        const res = await POST({}, ctx);

        expect(res.status).toBe(409);
        expect(res.body.code).toBe('ORDER_NOT_PAID');
    });

    test('بازیابی ناموفق با خطای COURSE_ACCESS_DELIVERY_FAILED به‌درستی گزارش می‌شود', async () => {
        getServerSession.mockResolvedValue({ user: { jwt: 'admin-jwt', role: { type: 'administrator' } } });
        global.fetch = jest.fn().mockResolvedValue({
            ok: false,
            status: 500,
            json: async () => ({
                success: false,
                code: 'COURSE_ACCESS_DELIVERY_FAILED',
                error: 'بازیابی دسترسی دوره با خطا مواجه شد.',
            }),
        });

        const res = await POST({}, ctx);

        expect(res.status).toBe(500);
        expect(res.body.code).toBe('COURSE_ACCESS_DELIVERY_FAILED');
    });

    test('helper در صورت ارسال سفارش پرداخت‌نشده بدون ارسال درخواست شبکه 409 برمی‌گرداند', async () => {
        global.fetch = jest.fn();
        const result = await recoverPaidOrderDelivery('order-doc-1', {
            authToken: 'admin-jwt',
            order: { orderStatus: 'pending', paymentStatus: 'pending_payment' },
            baseUrl: 'http://strapi.test',
        });

        expect(result.ok).toBe(false);
        expect(result.status).toBe(409);
        expect(result.code).toBe('ORDER_NOT_PAID');
        expect(global.fetch).not.toHaveBeenCalled();
    });
});
