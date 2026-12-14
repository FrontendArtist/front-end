/** @jest-environment node */
import { GET } from './route';
import { revalidateTag } from 'next/cache';

jest.mock('next/cache', () => ({ revalidateTag: jest.fn() }));
jest.mock('@/lib/api', () => ({ getStrapiBaseUrl: () => 'http://strapi.test' }));

const makeRequest = (query = '') =>
    new Request(`https://site.test/api/products/availability${query ? `?${query}` : ''}`);

describe('GET /api/products/availability', () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
        jest.clearAllMocks();
    });

    afterEach(() => {
        global.fetch = originalFetch;
    });

    test('بدون شناسه محصول 400 برمی‌گرداند', async () => {
        const res = await GET(makeRequest());
        expect(res.status).toBe(400);
        expect(res.headers.get('cache-control')).toBe('no-store');
    });

    test('محصول موجود را با Cache-Control: no-store برمی‌گرداند و کش را باطل نمی‌کند', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ data: [{ id: 10, stock: 5, isAvailable: true }] }),
        });

        const res = await GET(makeRequest('slug=sample-book'));
        expect(res.status).toBe(200);
        expect(res.headers.get('cache-control')).toBe('no-store');
        expect(await res.json()).toEqual({ available: true, stock: 5, isAvailable: true });
        expect(revalidateTag).not.toHaveBeenCalled();
    });

    test('اگر موجودی صفر باشد کش products را فوری باطل می‌کند', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ data: [{ id: 10, stock: 0, isAvailable: true }] }),
        });

        const res = await GET(makeRequest('slug=sample-book'));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ available: false, stock: 0, isAvailable: true });
        expect(revalidateTag).toHaveBeenCalledWith('products', { expire: 0 });
    });

    test('اگر isAvailable false باشد کش products را فوری باطل می‌کند', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ data: [{ id: 10, stock: 3, isAvailable: false }] }),
        });

        const res = await GET(makeRequest('documentId=doc-123'));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ available: false, stock: 3, isAvailable: false });
        expect(revalidateTag).toHaveBeenCalledWith('products', { expire: 0 });
    });

    test('اگر محصول یافت نشود notFound: true برمی‌گرداند و کش products را باطل می‌کند', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ data: [] }),
        });

        const res = await GET(makeRequest('id=99'));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ available: false, stock: 0, isAvailable: false, notFound: true });
        expect(revalidateTag).toHaveBeenCalledWith('products', { expire: 0 });
    });

    test('در خطای استراپی 502 برمی‌گرداند', async () => {
        global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });

        const res = await GET(makeRequest('slug=sample-book'));
        expect(res.status).toBe(502);
        expect(res.headers.get('cache-control')).toBe('no-store');
    });

    test('موجودی یک تنوع خاص را بر اساس variantId برمی‌گرداند', async () => {
        const v2 = '22222222-2222-4222-8222-222222222222';
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                data: [{
                    id: 99,
                    stock: 7,
                    isAvailable: true,
                    hasVariants: true,
                    variants: [
                        { integrationId: '11111111-1111-4111-8111-111111111111', stock: 5, isAvailable: true },
                        { integrationId: v2, stock: 2, isAvailable: true },
                    ],
                }],
            }),
        });

        const res = await GET(makeRequest(`slug=local-cheese&variantId=${v2}`));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ available: true, stock: 2, isAvailable: true });
        expect(revalidateTag).not.toHaveBeenCalled();
    });
});
