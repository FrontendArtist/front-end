/** @jest-environment node */
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }));
jest.mock('@/lib/api', () => ({ STRAPI_API_URL: 'http://strapi.test' }));
jest.mock('@/lib/gatewayTopUp', () => ({ findAttempt: jest.fn().mockResolvedValue(null) }));
jest.mock('@/lib/sepMock', () => ({ getSepMockEnvironmentError: () => null, isSepMockEnabled: () => false }));
jest.mock('@/lib/revalidateCache', () => ({ invalidateProductsCache: jest.fn() }));
jest.mock('@/lib/sepPayment', () => ({
    verifySepTransaction: jest.fn(),
    reverseSepTransaction: jest.fn(),
    getSepErrorMessage: jest.fn((state) => `SEP:${state}`),
    SEP_TERMINAL_ID: 'test-terminal',
}));

const { verifySepTransaction } = require('@/lib/sepPayment');

function loadHandlers() {
    let handlers;
    jest.isolateModules(() => {
        handlers = require('./route');
    });
    return handlers;
}

function makeOrder(overrides = {}) {
    return {
        id: 42,
        documentId: 'order-doc-42',
        totalPrice: 1000,
        orderStatus: 'pending',
        paymentStatus: 'pending_payment',
        couponCode: 'OFF10',
        user: { id: 7 },
        items: [{ __component: 'order.course-order-item', courseId: 9, slug: 'course-9' }],
        ...overrides,
    };
}

function makeGetReq(query = 'State=OK&ResNum=order-doc-42&RefNum=bank-ref-42&TraceNo=trace-42') {
    return {
        url: `http://site.test/api/payment/verify?${query}`,
        headers: new Headers({ host: 'site.test' }),
    };
}

describe('payment/verify course access persistence & recovery guardrails', () => {
    const originalToken = process.env.STRAPI_API_TOKEN;
    const originalFetch = global.fetch;
    let logSpy;
    let warnSpy;
    let errorSpy;

    beforeEach(() => {
        process.env.STRAPI_API_TOKEN = 'test-strapi-token';
        verifySepTransaction.mockReset();
        verifySepTransaction.mockResolvedValue({
            success: true,
            resultCode: 0,
            transactionDetail: {
                OrginalAmount: 10000,
                StraceNo: 'bank-trace-42',
                RRN: 'bank-rrn-42',
            },
        });
        logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
        warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
        errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        if (originalToken === undefined) delete process.env.STRAPI_API_TOKEN;
        else process.env.STRAPI_API_TOKEN = originalToken;
        global.fetch = originalFetch;
        logSpy.mockRestore();
        warnSpy.mockRestore();
        errorSpy.mockRestore();
    });

    test('پرداخت موفق و تحویل موفق: وضعیت success بدون بازنویسی user.courses و با مصرف کوپن', async () => {
        const { GET } = loadHandlers();
        const order = makeOrder();
        const calls = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            calls.push({ url: String(url), method: init.method || 'GET', body: init.body });
            if (init.method === 'PUT' && String(url).includes('/api/orders/')) {
                return { ok: true, json: async () => ({ data: { ...order, orderStatus: 'paid', paymentStatus: 'paid' } }) };
            }
            if (String(url).includes('/api/users/7?')) {
                return { ok: true, json: async () => ({ id: 7, courses: [{ id: 1 }], enrolledChapters: [], cartData: null }) };
            }
            if (String(url).includes('/api/coupons/consume')) {
                return { ok: true, json: async () => ({ ok: true }) };
            }
            return { ok: true, json: async () => ({ data: [order] }) };
        });

        const res = await GET(makeGetReq());
        const params = new URL(res.headers.get('location')).searchParams;

        expect(params.get('status')).toBe('success');
        expect(params.get('orderId')).toBe('order-doc-42');
        expect(params.get('traceNo')).toBe('bank-trace-42');
        expect(calls.some((c) => c.url.includes('/api/coupons/consume'))).toBe(true);
        const userPut = calls.find((c) => c.method === 'PUT' && c.url.includes('/api/users/7'));
        expect(userPut).toBeUndefined();
    });

    test('دو callback خرید فصل: پاسخ قدیمی پروفایل نباید فصل خرید دوم را بازنویسی کند', async () => {
        const { GET } = loadHandlers();
        const orders = [42, 43].map((id) => makeOrder({
            id,
            documentId: `order-doc-${id}`,
            couponCode: null,
            items: [{
                __component: 'order.course-order-item',
                courseId: 9,
                chapterId: id,
                chapterIntegrationId: `chapter-uuid-${id}`,
            }],
        }));
        const user = { id: 7, enrolledChapters: [10], enrolledChapterIntegrationIds: ['existing'], cartData: null };
        let firstProfileRead;
        const firstRead = new Promise((resolve) => { firstProfileRead = resolve; });
        let releaseFirstProfile;
        const firstRelease = new Promise((resolve) => { releaseFirstProfile = resolve; });
        let profileReads = 0;
        const userWrites = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            const path = new URL(url);
            if (init.method === 'PUT' && path.pathname.startsWith('/api/orders/')) {
                const order = orders.find((o) => path.pathname.endsWith(o.documentId));
                const chapter = order.items[0];
                // مدل تحویل تراکنشی بک‌اند؛ آزمون PG این رفتار را جداگانه اثبات می‌کند.
                user.enrolledChapters.push(chapter.chapterId);
                user.enrolledChapterIntegrationIds.push(chapter.chapterIntegrationId);
                Object.assign(order, { orderStatus: 'paid', paymentStatus: 'paid' });
                return { ok: true, json: async () => ({ data: order }) };
            }
            if (path.pathname === '/api/orders') {
                return { ok: true, json: async () => ({
                    data: orders.filter((o) => o.documentId === path.searchParams.get('filters[documentId][$eq]')),
                }) };
            }
            if (path.pathname === '/api/users/7' && init.method === 'PUT') {
                const payload = JSON.parse(init.body);
                userWrites.push(payload);
                Object.assign(user, payload);
                return { ok: true };
            }
            if (path.pathname === '/api/users/7') {
                const snapshot = JSON.parse(JSON.stringify(user));
                profileReads += 1;
                if (profileReads === 1) {
                    firstProfileRead();
                    await firstRelease;
                }
                return { ok: true, json: async () => snapshot };
            }
            throw new Error(`Unexpected request: ${url}`);
        });

        const first = GET(makeGetReq());
        await firstRead;
        try {
            const second = await GET(makeGetReq('State=OK&ResNum=order-doc-43&RefNum=bank-ref-43'));
            expect(new URL(second.headers.get('location')).searchParams.get('status')).toBe('success');
        } finally {
            releaseFirstProfile();
        }
        const firstResult = await first;
        expect(new URL(firstResult.headers.get('location')).searchParams.get('status')).toBe('success');
        expect(user.enrolledChapters).toEqual([10, 42, 43]);
        expect(user.enrolledChapterIntegrationIds).toEqual(['existing', 'chapter-uuid-42', 'chapter-uuid-43']);
        expect(userWrites).toEqual([]);
        await GET(makeGetReq());
        expect(verifySepTransaction).toHaveBeenCalledTimes(2);
    });

    test('پاکسازی سبد خرید فصل در برخورد نسخه فقط cartData را دوباره می‌نویسد', async () => {
        const { GET } = loadHandlers();
        const order = makeOrder({
            couponCode: null,
            items: [{ __component: 'order.course-order-item', courseId: 9, chapterId: 42, chapterIntegrationId: 'uuid-42' }],
        });
        const purchased = { type: 'chapter', id: 'chapter-42', chapterId: 42, courseId: 9, price: 100 };
        const other = { type: 'product', id: 'other', price: 50 };
        const later = { type: 'product', id: 'later', price: 30 };
        const cart = (revision, items) => ({ revision, state: { items } });
        const writes = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            const path = new URL(url).pathname;
            if (path.startsWith('/api/orders/') && init.method === 'PUT') {
                return { ok: true, json: async () => ({ data: { ...order, orderStatus: 'paid', paymentStatus: 'paid' } }) };
            }
            if (path === '/api/users/7' && init.method === 'PUT') {
                writes.push(JSON.parse(init.body));
                if (writes.length === 1) {
                    return { ok: false, status: 409, json: async () => ({ cartData: cart(2, [purchased, other, later]) }) };
                }
                return { ok: true };
            }
            if (path === '/api/users/7') {
                return { ok: true, json: async () => ({ id: 7, cartData: cart(1, [purchased, other]) }) };
            }
            return { ok: true, json: async () => ({ data: [order] }) };
        });

        const res = await GET(makeGetReq());
        expect(new URL(res.headers.get('location')).searchParams.get('status')).toBe('success');
        expect(writes).toHaveLength(2);
        expect(writes.map(Object.keys)).toEqual([['cartData'], ['cartData']]);
        expect(writes[0].cartData.state.items).toEqual([other]);
        expect(writes[1].cartData.revision).toBe(2);
        expect(writes[1].cartData.state.items).toEqual([other, later]);
    });

    test('پرداخت موفق و خطای COURSE_ACCESS_DELIVERY_FAILED: بدون success، بدون مصرف کوپن، بدون تغییر دسترسی/سبد و بدون تکرار PUT', async () => {
        const { GET } = loadHandlers();
        const order = makeOrder();
        const calls = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            calls.push({ url: String(url), method: init.method || 'GET' });
            if (init.method === 'PUT' && String(url).includes('/api/orders/')) {
                return {
                    ok: false,
                    status: 500,
                    statusText: 'Internal Server Error',
                    text: async () => JSON.stringify({
                        code: 'COURSE_ACCESS_DELIVERY_FAILED',
                        error: 'ثبت دسترسی دوره با خطا مواجه شد و تغییر سفارش بازگردانده شد.',
                    }),
                };
            }
            return { ok: true, json: async () => ({ data: [order] }) };
        });

        const res = await GET(makeGetReq());
        const params = new URL(res.headers.get('location')).searchParams;

        expect(params.get('status')).toBe('order_verification_pending');
        expect(params.get('orderId')).toBe('order-doc-42');
        expect(params.get('traceNo')).toBe('bank-trace-42');
        expect(params.get('message')).toContain('مجدداً پرداخت نکنید');

        const orderPuts = calls.filter((c) => c.method === 'PUT' && c.url.includes('/api/orders/'));
        expect(orderPuts).toHaveLength(1); // عدم تلاش مجدد روی شناسه عددی پس از rollback قطعی
        expect(calls.some((c) => c.url.includes('/api/coupons/consume'))).toBe(false);
        expect(calls.some((c) => c.url.includes('/api/users/'))).toBe(false);
        expect(calls.some((c) => c.url.includes('recover-delivery'))).toBe(false);
    });

    test('timeout/خطای شبکه هنگام ثبت paid و نامشخص‌ماندن سفارش در read-back: وضعیت order_verification_pending بدون تکرار آثار', async () => {
        const { GET } = loadHandlers();
        const order = makeOrder();
        const calls = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            calls.push({ url: String(url), method: init.method || 'GET' });
            if (init.method === 'PUT' && String(url).includes('/api/orders/')) {
                const timeoutErr = new Error('Request timed out');
                timeoutErr.name = 'TimeoutError';
                throw timeoutErr;
            }
            return { ok: true, json: async () => ({ data: [order] }) };
        });

        const res = await GET(makeGetReq());
        const params = new URL(res.headers.get('location')).searchParams;

        expect(params.get('status')).toBe('order_verification_pending');
        expect(params.get('orderId')).toBe('order-doc-42');
        expect(params.get('traceNo')).toBe('bank-trace-42');
        expect(calls.filter((c) => c.method === 'PUT' && c.url.includes('/api/orders/'))).toHaveLength(1);
        expect(calls.filter((c) => c.method === 'GET' && c.url.includes('/api/orders?'))).toHaveLength(2); // خواندن اولیه + read-back
        expect(calls.some((c) => c.url.includes('/api/coupons/consume'))).toBe(false);
        expect(calls.some((c) => c.url.includes('/api/users/'))).toBe(false);
    });

    test('timeout/خطای شبکه هنگام ثبت paid ولی read-back تأیید می‌کند سفارش paid شده است: ادامه امن بدون PUT یا verify مجدد', async () => {
        const { GET } = loadHandlers();
        const order = makeOrder();
        const paidOrder = makeOrder({ orderStatus: 'paid', paymentStatus: 'paid' });
        let orderReads = 0;
        const calls = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            calls.push({ url: String(url), method: init.method || 'GET' });
            if (init.method === 'PUT' && String(url).includes('/api/orders/')) {
                throw new Error('socket hang up');
            }
            if (String(url).includes('/api/orders?')) {
                orderReads += 1;
                return { ok: true, json: async () => ({ data: [orderReads === 1 ? order : paidOrder] }) };
            }
            if (String(url).includes('/api/users/7?')) {
                return { ok: true, json: async () => ({ id: 7, courses: [], enrolledChapters: [], cartData: null }) };
            }
            return { ok: true, json: async () => ({ ok: true }) };
        });

        const res = await GET(makeGetReq());
        const params = new URL(res.headers.get('location')).searchParams;

        expect(params.get('status')).toBe('success');
        expect(verifySepTransaction).toHaveBeenCalledTimes(1);
        expect(calls.filter((c) => c.method === 'PUT' && c.url.includes('/api/orders/'))).toHaveLength(1);
        expect(calls.some((c) => c.url.includes('/api/coupons/consume'))).toBe(true);
    });

    test('callback تکراری روی سفارش paid: بدون verify مجدد، بدون مصرف مجدد کوپن و بدون recover-delivery', async () => {
        const { GET } = loadHandlers();
        const paidOrder = makeOrder({ orderStatus: 'paid', paymentStatus: 'paid', refNum: 'prev-ref', traceNo: 'prev-trace' });
        global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ data: [paidOrder] }) }));

        const res = await GET(makeGetReq());
        const params = new URL(res.headers.get('location')).searchParams;

        expect(params.get('status')).toBe('success');
        expect(params.get('traceNo')).toBe('prev-trace');
        expect(verifySepTransaction).not.toHaveBeenCalled();
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('عدم رگرسیون: پرداخت لغوشده و ناموفق همچنان cancel و failed برمی‌گردانند', async () => {
        const { GET } = loadHandlers();
        const order = makeOrder();
        global.fetch = jest.fn(async (_url, init = {}) => {
            if (init.method === 'PUT') return { ok: true, json: async () => ({ data: order }) };
            return { ok: true, json: async () => ({ data: [order] }) };
        });

        const cancelRes = await GET(makeGetReq('State=CanceledByUser&ResNum=order-doc-42'));
        expect(new URL(cancelRes.headers.get('location')).searchParams.get('status')).toBe('cancel');

        const failedRes = await GET(makeGetReq('State=Failed&ResNum=order-doc-42'));
        expect(new URL(failedRes.headers.get('location')).searchParams.get('status')).toBe('failed');
        expect(verifySepTransaction).not.toHaveBeenCalled();
    });

    test('404 COURSE_NOT_FOUND در PUT: نباید با شناسه عددی retry شود و نباید success/coupon/user update انجام شود', async () => {
        const { GET } = loadHandlers();
        const order = makeOrder();
        const calls = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            calls.push({ url: String(url), method: init.method || 'GET' });
            if (init.method === 'PUT' && String(url).includes('/api/orders/')) {
                return {
                    ok: false,
                    status: 404,
                    statusText: 'Not Found',
                    text: async () => JSON.stringify({
                        code: 'COURSE_NOT_FOUND',
                        error: 'دورهٔ هدف برای تحویل سفارش یافت نشد.',
                    }),
                };
            }
            return { ok: true, json: async () => ({ data: [order] }) };
        });

        const res = await GET(makeGetReq());
        const params = new URL(res.headers.get('location')).searchParams;

        expect(params.get('status')).toBe('order_verification_pending');
        expect(params.get('orderId')).toBe('order-doc-42');
        expect(params.get('traceNo')).toBe('bank-trace-42');

        const orderPuts = calls.filter((c) => c.method === 'PUT' && c.url.includes('/api/orders/'));
        expect(orderPuts).toHaveLength(1);
        expect(orderPuts[0].url).toBe('http://strapi.test/api/orders/order-doc-42');
        expect(calls.some((c) => c.url.includes('/api/coupons/consume'))).toBe(false);
        expect(calls.some((c) => c.url.includes('/api/users/'))).toBe(false);
    });

    test.each([
        ['INVALID_COURSE_ITEM', 'آیتم دوره در سفارش نامعتبر است و شناسهٔ دوره یا فصل ندارد.'],
        ['ORDER_USER_NOT_FOUND', 'کاربر مرتبط با این سفارش یافت نشد.'],
    ])('422 %s در PUT: وضعیت order_verification_pending بدون retry، کوپن یا تغییر کاربر', async (code, message) => {
        const { GET } = loadHandlers();
        const order = makeOrder();
        const calls = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            calls.push({ url: String(url), method: init.method || 'GET' });
            if (init.method === 'PUT' && String(url).includes('/api/orders/')) {
                return {
                    ok: false,
                    status: 422,
                    statusText: 'Unprocessable Entity',
                    text: async () => JSON.stringify({ code, error: message }),
                };
            }
            return { ok: true, json: async () => ({ data: [order] }) };
        });

        const res = await GET(makeGetReq());
        const params = new URL(res.headers.get('location')).searchParams;

        expect(params.get('status')).toBe('order_verification_pending');
        expect(calls.filter((c) => c.method === 'PUT' && c.url.includes('/api/orders/'))).toHaveLength(1);
        expect(calls.some((c) => c.url.includes('/api/coupons/consume'))).toBe(false);
        expect(calls.some((c) => c.url.includes('/api/users/'))).toBe(false);
    });

    test('404 واقعی سفارش (NotFoundError بدون کد تحویل): fallback به شناسه عددی مجاز است و سفارش ثبت می‌شود', async () => {
        const { GET } = loadHandlers();
        const order = makeOrder();
        const calls = [];
        global.fetch = jest.fn(async (url, init = {}) => {
            calls.push({ url: String(url), method: init.method || 'GET' });
            if (init.method === 'PUT' && String(url).endsWith('/api/orders/order-doc-42')) {
                return {
                    ok: false,
                    status: 404,
                    statusText: 'Not Found',
                    text: async () => JSON.stringify({
                        data: null,
                        error: { status: 404, name: 'NotFoundError', message: 'Not Found', details: {} },
                    }),
                };
            }
            if (init.method === 'PUT' && String(url).endsWith('/api/orders/42')) {
                return { ok: true, json: async () => ({ data: { ...order, orderStatus: 'paid', paymentStatus: 'paid' } }) };
            }
            if (String(url).includes('/api/users/7?')) {
                return { ok: true, json: async () => ({ id: 7, courses: [], enrolledChapters: [], cartData: null }) };
            }
            if (String(url).includes('/api/coupons/consume')) {
                return { ok: true, json: async () => ({ ok: true }) };
            }
            return { ok: true, json: async () => ({ data: [order] }) };
        });

        const res = await GET(makeGetReq());
        const params = new URL(res.headers.get('location')).searchParams;

        expect(params.get('status')).toBe('success');
        const orderPuts = calls.filter((c) => c.method === 'PUT' && c.url.includes('/api/orders/'));
        expect(orderPuts).toHaveLength(2);
        expect(orderPuts[0].url).toBe('http://strapi.test/api/orders/order-doc-42');
        expect(orderPuts[1].url).toBe('http://strapi.test/api/orders/42');
    });
});
