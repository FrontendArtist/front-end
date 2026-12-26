/** @jest-environment node */
import { GET, PUT, computeAddressVersion } from './route';
import { getServerSession } from 'next-auth';

jest.mock('next-auth', () => ({ getServerSession: jest.fn() }));
jest.mock('@/lib/auth', () => ({ lightAuthOptions: {} }));

describe('/api/profile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getServerSession.mockResolvedValue({ user: { id: 12 } });
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 12, cartData: { state: { items: [] } } }),
    });
  });

  test('include=cart فقط فیلدهای id و cartData را بدون populate می‌گیرد', async () => {
    const res = await GET(new Request('https://site.test/api/profile?include=cart'));
    expect(res.status).toBe(200);
    const fetchedUrl = String(fetch.mock.calls[0][0]);
    expect(fetchedUrl).toContain('fields%5B0%5D=id');
    expect(fetchedUrl).toContain('fields%5B1%5D=cartData');
    expect(fetchedUrl).not.toContain('populate');
  });

  test('include=basic فقط فیلدهای نام و تلفن را بدون cartData و populate می‌گیرد', async () => {
    const res = await GET(new Request('https://site.test/api/profile?include=basic'));
    expect(res.status).toBe(200);
    const fetchedUrl = String(fetch.mock.calls[0][0]);
    expect(fetchedUrl).toContain('firstName');
    expect(fetchedUrl).toContain('phoneNumber');
    expect(fetchedUrl).not.toContain('cartData');
    expect(fetchedUrl).not.toContain('populate');
  });

  test('include=courses فقط فیلدهای سبک دوره را می‌گیرد و publishedAt را شامل می‌شود', async () => {
    const res = await GET(new Request('https://site.test/api/profile?include=courses'));
    expect(res.status).toBe(200);
    const fetchedUrl = String(fetch.mock.calls[0][0]);
    expect(fetchedUrl).toContain('populate%5Bcourses%5D%5Bfields%5D');
    expect(fetchedUrl).toContain('publishedAt');
    expect(fetchedUrl).not.toContain('address');
  });

  test('پاسخ پیش‌فرض و include=courses دوره‌های تکراری را یکتاسازی و Draft منتشرنشده را حذف می‌کنند', async () => {
    const mixedCourses = [
      { id: 10, documentId: 'doc-1', title: 'Draft', slug: 'c1', publishedAt: null },
      { id: 11, documentId: 'doc-1', title: 'Published', slug: 'c1', publishedAt: '2026-10-01T00:00:00.000Z' },
      { id: 12, documentId: 'doc-draft-only', title: 'Secret Draft', slug: 'secret', publishedAt: null },
      { id: 13, documentId: 'doc-no-pub-field', title: 'Legacy', slug: 'legacy' },
    ];
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 12, courses: mixedCourses }),
    });

    const defaultRes = await GET(new Request('https://site.test/api/profile'));
    const defaultBody = await defaultRes.json();
    expect(defaultBody.courses.map((c) => c.id)).toEqual([11, 13]);

    const includeRes = await GET(new Request('https://site.test/api/profile?include=courses'));
    const includeBody = await includeRes.json();
    expect(includeBody.courses.map((c) => c.id)).toEqual([11, 13]);
  });

  test('PUT فقط برای cartData پاسخ سبک برمی‌گرداند', async () => {
    const res = await PUT(
      new Request('https://site.test/api/profile', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedUserId: 12, cartData: { revision: null, state: { items: [{ id: 1 }] } } }),
      })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      id: 12,
      cartData: { state: { items: [] } },
    });
  });

  test('rejects a stale tab belonging to another account before calling Strapi', async () => {
    const res = await PUT(new Request('https://site.test/api/profile', { method: 'PUT',
      body: JSON.stringify({ expectedUserId: 99, cartData: { revision: 1, state: { items: [] } } }) }));
    expect(res.status).toBe(409);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('returns the current cart on a conditional write conflict', async () => {
    const conflict = { code: 'CART_REVISION_CONFLICT', cartData: { revision: 5, state: { items: [] } } };
    fetch.mockResolvedValueOnce({ ok: false, status: 409, text: async () => JSON.stringify(conflict) });
    const res = await PUT(new Request('https://site.test/api/profile', { method: 'PUT',
      body: JSON.stringify({ expectedUserId: 12, cartData: { revision: 4, state: { items: [] } } }) }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual(conflict);
  });

  test('computeAddressVersion دقیقاً با الگوریتم physicalCartQuote استرپی یکسان است', () => {
    // بارگذاری مستقیم physicalCartQuote از بک‌اند برای تطبیق ۱:۱ هش
    const path = require('node:path');
    const backendQuote = require(path.resolve(process.cwd(), '../backend/src/services/physicalCartQuote'));
    const address = {
      recipientName: ' علی رضایی ',
      recipientPhone: ' 09123456789 ',
      fullAddress: ' تهران، خیابان انقلاب، پلاک ۱۰ ',
      postalCode: '',
      cityLink: {
        documentId: 'city-tehran-1',
        name: ' تهران ',
        province: { name: ' تهران ' },
      },
    };
    const strapiVersion = backendQuote.addressOf(
      { is_foreigner: false, address },
      [{ type: 'product' }],
      false
    ).addressVersion;
    expect(computeAddressVersion(address)).toBe(strapiVersion);
  });
});
