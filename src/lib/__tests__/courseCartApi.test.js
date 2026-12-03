import { getCourseCartId, prepareCourseCart, getCourseCart, getExistingCourseCartId, getActiveCourseCart, cancelActiveCourseCart, hasActiveCourseCart, adoptActiveCourseCart } from '../courseCartApi';

beforeEach(() => sessionStorage.clear());

const ready = cartId => ({ cartId, status: 'Ready', expiresAtUtc: '2099-01-01T00:00:00Z' });
const response = data => ({ ok: true, json: async () => data });

test('شناسهٔ پرداخت فقط‌خواندنی فقط پس از آماده‌سازی واقعی قابل بازیابی است', async () => {
    const userId = 'preview-user';
    const ids = ['preview-course'];
    global.fetch = jest.fn();
    expect(getExistingCourseCartId(userId, ids, null)).toBeNull();
    expect(sessionStorage.length).toBe(0);
    const id = getCourseCartId(userId, ids, null, 1);
    expect(getExistingCourseCartId(userId, ids, null, 1)).toBeNull();
    fetch.mockResolvedValueOnce(response(ready(id)));
    await prepareCourseCart({ cartId: id, externalCourseIds: ids, couponCode: null }, 'jwt');
    expect(getExistingCourseCartId(userId, ids, null, 1)).toBe(id);
    expect(getExistingCourseCartId(userId, ids, null, 2)).toBeNull();
    expect(getExistingCourseCartId('other', ids, null, 1)).toBeNull();
    fetch.mockResolvedValueOnce(response({ cartId: id, status: 'AwaitingTopUp' }));
    await getCourseCart(id, 'jwt');
    expect(getExistingCourseCartId(userId, ids, null, 2)).toBe(id);
});

test('لغو مصرف‌کننده درخواست مشترک را قطع نمی‌کند و دو آماده‌سازی یک رزرو دارند', async () => {
    let finish;
    global.fetch = jest.fn(() => new Promise(resolve => { finish = resolve; }));
    const body = { cartId: getCourseCartId(7, ['shared'], null), externalCourseIds: ['shared'], couponCode: null };
    const controller = new AbortController();
    const first = prepareCourseCart(body, 'jwt', controller.signal);
    const second = prepareCourseCart(body, 'jwt');
    const canceled = expect(first).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].signal).toBeUndefined();
    finish(response(ready(body.cartId)));
    await canceled;
    await expect(second).resolves.toMatchObject({ status: 'Ready' });
});

test('حذف و افزودن همان دوره رزرو قبلی را پیش از دریافت قیمت روز آزاد می‌کند', async () => {
    const first = getCourseCartId(7, ['repriced'], 'LAST', 1);
    global.fetch = jest.fn().mockResolvedValueOnce(response(ready(first)));
    await prepareCourseCart({ cartId: first, externalCourseIds: ['repriced'], couponCode: 'LAST' }, 'jwt');
    const next = getCourseCartId(7, ['repriced'], 'LAST', 3);
    expect(next).not.toBe(first);
    fetch.mockResolvedValueOnce(response({ cartId: first, status: 'Failed' }))
        .mockResolvedValueOnce(response({ ...ready(next), priceInNoor: 250 }));
    await expect(prepareCourseCart({ cartId: next, externalCourseIds: ['repriced'], couponCode: 'LAST' }, 'jwt'))
        .resolves.toMatchObject({ priceInNoor: 250 });
    expect(fetch.mock.calls[1][0]).toContain(`/${first}/cancel`);
    expect(fetch.mock.calls[2][0]).toContain('/checkout');
});

test('خطای آزادسازی مانع رزرو تازه می‌شود و تلاش مجدد همان لغو را تکرار می‌کند', async () => {
    const first = getCourseCartId(7, ['before'], 'LAST');
    global.fetch = jest.fn().mockResolvedValueOnce(response(ready(first)));
    await prepareCourseCart({ cartId: first, externalCourseIds: ['before'], couponCode: 'LAST' }, 'jwt');
    const next = getCourseCartId(7, ['after'], 'LAST');
    const body = { cartId: next, externalCourseIds: ['after'], couponCode: 'LAST' };
    fetch.mockResolvedValueOnce({ ok: false, json: async () => ({ code: 'CART_UNAVAILABLE' }) });
    await expect(prepareCourseCart(body, 'jwt')).rejects.toMatchObject({ code: 'CART_UNAVAILABLE' });
    expect(fetch).toHaveBeenCalledTimes(2);
    fetch.mockResolvedValueOnce(response({ cartId: first, status: 'Failed' })).mockResolvedValueOnce(response(ready(next)));
    await prepareCourseCart(body, 'jwt');
    expect(fetch.mock.calls[2][0]).toContain(`/${first}/cancel`);
});

test.each(['AwaitingTopUp', 'Paid'])('سبد %s هنگام تغییر انتخاب و بازگشت، دوباره قیمت‌گذاری نمی‌شود', async status => {
    const first = getCourseCartId(7, ['bank'], null, 1);
    global.fetch = jest.fn().mockResolvedValueOnce(response(ready(first)));
    await prepareCourseCart({ cartId: first, externalCourseIds: ['bank'], couponCode: null }, 'jwt');
    // شارژ در route سرور ساخته شده و مرورگر هنوز وضعیت تازه را دریافت نکرده است.
    const next = getCourseCartId(7, ['bank'], null, 3);
    fetch.mockResolvedValueOnce(response({ cartId: first, status, priceInNoor: 105 }));
    await expect(prepareCourseCart({ cartId: next, externalCourseIds: ['bank'], couponCode: null }, 'jwt'))
        .resolves.toMatchObject({ cartId: first, status, priceInNoor: 105 });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(getCourseCartId(7, ['bank'], null, 4)).toBe(first);
});

test('شناسه تکرار برای همان کاربر، اقلام و کوپن ثابت می‌ماند', () => {
    const id = getCourseCartId(7, ['one', 'two'], 'ALL10');
    expect(getCourseCartId(7, ['two', 'one'], 'ALL10')).toBe(id);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('تغییر کوپن، اقلام یا کاربر شناسه جدید می‌سازد', () => {
    const ids = [
        getCourseCartId(7, ['one', 'two'], 'ALL10'),
        getCourseCartId(7, ['one', 'two'], 'OTHER'),
        getCourseCartId(7, ['one'], 'ALL10'),
        getCourseCartId(8, ['one', 'two'], 'ALL10'),
    ];
    expect(new Set(ids).size).toBe(4);
});

test('تغییر تعداد کالای فیزیکی شناسه سبد را عوض می‌کند', () => {
    const items1 = [{ externalId: 'prod-1', type: 'product', quantity: 1 }];
    const items2 = [{ externalId: 'prod-1', type: 'product', quantity: 2 }];
    const id1 = getCourseCartId(7, null, null, 0, items1);
    const id2 = getCourseCartId(7, null, null, 0, items2);
    expect(id1).not.toBe(id2);
});

test('پس از انقضای قیمت، بررسی مجدد شناسه همان سبد را حفظ می‌کند', () => {
    const oldId = getCourseCartId(7, ['one'], null);
    sessionStorage.setItem(`course-cart-expiry:${oldId}`, '2000-01-01T00:00:00Z');
    expect(getCourseCartId(7, ['one'], null)).toBe(oldId);
});

test('فقط اقلام تایپ‌دار و کوپن به مسیر عام سبد بای‌مانی فرستاده می‌شود (BND-09)', async () => {
    const body = { cartId: 'cart-1', externalCourseIds: ['one', 'two'], couponCode: 'ALL10' };
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'Ready', priceInNoor: 189 }) });
    expect((await prepareCourseCart(body, 'jwt')).priceInNoor).toBe(189);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
        cartId: 'cart-1',
        items: [{ externalId: 'one', type: 'course', quantity: 1 }, { externalId: 'two', type: 'course', quantity: 1 }],
        couponCode: 'ALL10',
    });
    expect(fetch.mock.calls[0][0]).toMatch(/\/api\/carts\/checkout$/);
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer jwt');
});

test.each(['Failed', 'Expired'])('سبد %s در بررسی بعدی همان شناسه را دارد', async status => {
    const id = getCourseCartId(7, ['failed-course'], null);
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ status }) });
    await prepareCourseCart({ cartId: id, externalCourseIds: ['failed-course'], couponCode: null }, 'jwt');
    expect(getCourseCartId(7, ['failed-course'], null)).toBe(id);
});

test('استعلام شکست قطعی، حفاظت انتظار قدیمی مرورگر را پاک می‌کند', async () => {
    const id = getCourseCartId(7, ['bank-back'], null, 1);
    sessionStorage.setItem(`course-cart-status:${id}`, 'AwaitingTopUp');
    global.fetch = jest.fn().mockResolvedValue(response({ cartId: id, status: 'Failed', topUpStatus: 'Rejected' }));
    await getCourseCart(id, 'jwt');
    expect(sessionStorage.getItem(`course-cart-status:${id}`)).toBe('Failed');
    expect(getCourseCartId(7, ['bank-back'], null, 1)).toBe(id);
});

test('مسدودبودن حافظه مرورگر مانع ساخت و تثبیت سبد نمی‌شود', async () => {
    const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const remove = jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked'); });
    try {
        const id = getCourseCartId(7, ['storage-denied'], 'COUPON');
        expect(getCourseCartId(7, ['storage-denied'], 'COUPON')).toBe(id);
        global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'Ready', expiresAtUtc: '2099-01-01T00:00:00Z' }) });
        await expect(prepareCourseCart({ cartId: id, externalCourseIds: ['storage-denied'], couponCode: 'COUPON' }, 'jwt')).resolves.toEqual(expect.objectContaining({ status: 'Ready' }));
    } finally { get.mockRestore(); set.mockRestore(); remove.mockRestore(); }
});

test('سبد Paid دارای کالای فیزیکی دوباره استفاده نمی‌شود اما سبد Paid دوره محافظت می‌ماند', async () => {
    global.fetch = jest.fn();
    const product = [{ externalId: 'p1', type: 'product', quantity: 1 }];
    const productId = getCourseCartId(9, [], null, 0, product);
    fetch.mockResolvedValueOnce(response({ cartId: productId, status: 'Paid' }));
    await getCourseCart(productId, 'jwt');
    expect(getExistingCourseCartId(9, [], null, 0, product)).toBeNull();
    expect(getCourseCartId(9, [], null, 0, product)).not.toBe(productId);

    const courseId = getCourseCartId(9, ['c1'], null);
    fetch.mockResolvedValueOnce(response({ cartId: courseId, status: 'Paid' }));
    await getCourseCart(courseId, 'jwt');
    expect(getCourseCartId(9, ['c1'], null)).toBe(courseId);
});

test('خرید دوبارهٔ کالا پس از سبد Paid قبلی، سبد Paid قبلی را برنمی‌گرداند', async () => {
    const product = [{ externalId: 'p2', type: 'product', quantity: 1 }];
    const firstId = getCourseCartId(11, [], null, 0, product);
    global.fetch = jest.fn().mockResolvedValueOnce(response(ready(firstId)));
    await prepareCourseCart({ cartId: firstId, items: product, externalCourseIds: [], couponCode: null }, 'jwt');
    fetch.mockResolvedValueOnce(response({ cartId: firstId, status: 'Paid' }));
    await getCourseCart(firstId, 'jwt');

    const secondId = getCourseCartId(11, [], null, 0, product);
    expect(secondId).not.toBe(firstId);
    fetch.mockResolvedValueOnce(response({ cartId: firstId, status: 'Paid' }));
    fetch.mockResolvedValueOnce(response({ cartId: secondId, status: 'AwaitingTopUp' }));
    const data = await prepareCourseCart({ cartId: secondId, items: product, externalCourseIds: [], couponCode: null }, 'jwt');
    expect(data.cartId).toBe(secondId);
    expect(fetch.mock.calls.at(-1)[0]).toMatch(/\/checkout$/);
});

test('خطای موجودی بای‌مانی کد و جزئیات قلم را به فراخوان می‌رساند', async () => {
    const id = getCourseCartId(8, ['stock'], null);
    const lineError = { externalId: 'prod-1', reason: 'OUT_OF_STOCK', availableQuantity: 0 };
    global.fetch = jest.fn().mockResolvedValueOnce({
        ok: false,
        json: async () => ({ code: 'CART_STOCK_UNAVAILABLE', error: 'موجودی تمام شده است.', lineError }),
    });
    await expect(prepareCourseCart({ cartId: id, externalCourseIds: ['stock'], couponCode: null }, 'jwt'))
        .rejects.toMatchObject({ code: 'CART_STOCK_UNAVAILABLE', message: 'موجودی تمام شده است.', lineError });
});

test('getActiveCourseCart برای ۲٠۴ مقدار null می‌دهد و در ۲٠٠ شناسه سبد فعال را در sessionStorage نگه می‌دارد', async () => {
    global.fetch = jest.fn()
        .mockResolvedValueOnce({ status: 204, ok: true, json: async () => ({}) })
        .mockResolvedValueOnce(response({ cartId: 'active-99', status: 'Ready', expiresAtUtc: '2099-01-01T00:00:00Z' }));

    await expect(getActiveCourseCart('jwt', undefined, 55)).resolves.toBeNull();
    expect(hasActiveCourseCart(55)).toBe(false);

    const active = await getActiveCourseCart('jwt', undefined, 55);
    expect(active).toMatchObject({ cartId: 'active-99', status: 'Ready' });
    expect(hasActiveCourseCart(55)).toBe(true);
    expect(JSON.parse(sessionStorage.getItem('course-cart-active:55'))).toMatchObject({ cartId: 'active-99' });
});

test('cancelActiveCourseCart پس از لغو موفق کلید فعال را پاک می‌کند تا کلیک‌های پیاپی درخواست تکراری نفرستند', async () => {
    global.fetch = jest.fn()
        .mockResolvedValueOnce(response({ cartId: 'active-10', status: 'Ready', expiresAtUtc: '2099-01-01T00:00:00Z' }))
        .mockResolvedValueOnce(response({ cartId: 'active-10', status: 'Failed' }));

    await getActiveCourseCart('jwt', undefined, 77);
    expect(hasActiveCourseCart(77)).toBe(true);

    await cancelActiveCourseCart(77, 'jwt');
    expect(hasActiveCourseCart(77)).toBe(false);
    expect(sessionStorage.getItem('course-cart-active:77')).toBeNull();

    // فراخوانی دوم دیگر درخواست شبکه نمی‌فرستد
    await expect(cancelActiveCourseCart(77, 'jwt')).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
});

test('تغییر addressVersion کالای فیزیکی شناسه تازه می‌سازد و سبد غیرفیزیکی نسخه را نادیده می‌گیرد', () => {
    const product = [{ externalId: 'p-addr', type: 'product', quantity: 1 }];
    const first = getCourseCartId(7, null, 'OFF', 0, product, 'ver-1');
    sessionStorage.setItem(`course-cart-status:${first}`, 'Ready');
    sessionStorage.setItem(`course-cart-revision:${first}`, '0');
    expect(getCourseCartId(7, null, 'OFF', 0, product, 'ver-1')).toBe(first);
    expect(getExistingCourseCartId(7, null, 'OFF', 0, product, 'ver-1')).toBe(first);

    const next = getCourseCartId(7, null, 'OFF', 0, product, 'ver-2');
    expect(next).not.toBe(first);
    expect(getExistingCourseCartId(7, null, 'OFF', 0, product, 'ver-1')).toBe(first);

    const courseId = getCourseCartId(7, ['course-a'], null, 0, null, 'should-ignore');
    sessionStorage.setItem(`course-cart-status:${courseId}`, 'Ready');
    sessionStorage.setItem(`course-cart-revision:${courseId}`, '0');
    expect(getCourseCartId(7, ['course-a'], null, 0, null, 'other-version')).toBe(courseId);
    expect(getExistingCourseCartId(7, ['course-a'], null, 0, null, null)).toBe(courseId);
});

test('adoptActiveCourseCart کلید را با addressVersion هم‌خوان با getCourseCartId ذخیره می‌کند', () => {
    const items = [{ externalId: 'p-adopt', type: 'product', quantity: 2 }];
    adoptActiveCourseCart(7, { cartId: 'adopted-ready', status: 'Ready', expiresAtUtc: '2099-01-01T00:00:00Z' }, items, 'OFF', 3, 'ver-9');
    expect(getExistingCourseCartId(7, null, 'OFF', 3, items, 'ver-9')).toBe('adopted-ready');
    expect(getCourseCartId(7, null, 'OFF', 3, items, 'ver-9')).toBe('adopted-ready');
    expect(getCourseCartId(7, null, 'OFF', 3, items, 'ver-8')).not.toBe('adopted-ready');

    const courseItems = [{ externalId: 'c-adopt', type: 'course', quantity: 1 }];
    adoptActiveCourseCart(7, { cartId: 'adopted-course', status: 'Ready' }, courseItems, null, 0, 'ignored');
    expect(getCourseCartId(7, null, null, 0, courseItems, null)).toBe('adopted-course');
    expect(getExistingCourseCartId(7, null, null, 0, courseItems, 'anything')).toBe('adopted-course');
});
