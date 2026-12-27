import { BYEMONEY_API_URL } from '@/lib/byeMoneySync';
import { isNonEmptyUuid, normalizeNonEmptyUuid, parseReplaceTarget } from '@/lib/checkoutReplaceTarget';

const volatileStorage = new Map();
const cartKeys = new Map();
const cartOwners = new Map();
const preparations = new Map();
const preparationQueues = new Map();
function readStored(key) {
    try { return sessionStorage.getItem(key); } catch { return volatileStorage.get(key) || null; }
}
function writeStored(key, value) {
    if (value === null) volatileStorage.delete(key);
    else volatileStorage.set(key, value);
    try {
        if (value === null) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, value);
    } catch { /* در صورت مسدودبودن حافظه مرورگر، شناسه در همین صفحه حفظ می‌شود. */ }
}

async function requestCart(path, jwt, { body, method = 'GET', signal } = {}) {
    const response = await fetch(`${BYEMONEY_API_URL}/api/carts${path}`, {
        method, headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}), cache: 'no-store', signal,
    });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const code = data.code || (response.status === 503 ? 'CART_UNAVAILABLE' : undefined);
        const fallbackMessage = response.status === 503
            ? 'ارتباط با سامانه مالی موقتاً برقرار نشد. لطفاً لحظاتی بعد دوباره تلاش کنید.'
            : (data.error || data.message || (typeof data.errors?.[0] === 'string' ? data.errors[0] : 'دریافت وضعیت سبد ممکن نیست. دوباره تلاش کنید.'));
        const error = new Error(fallbackMessage);
        error.status = response.status;
        error.code = code;
        if (data.batchId) error.batchId = data.batchId;
        if (data.reason) error.reason = data.reason;
        if (data.lineError) error.lineError = data.lineError;
        throw error;
    }
    return data;
}

function buildCartIdentityItems(items, externalCourseIds) {
    if (Array.isArray(items) && items.length > 0) {
        return items.map(item => ({
            externalId: item.externalId || item.variantId || item.integrationId || item.documentId || item.id,
            type: item.type === 'course_chapter' || item.type === 'chapter' ? 'course_chapter'
                : item.type === 'product' ? 'product' : 'course',
            quantity: typeof item.quantity === 'number' && item.quantity > 0 ? item.quantity : 1,
        })).sort((a, b) => {
            const keyA = `${a.type}:${a.externalId}`;
            const keyB = `${b.type}:${b.externalId}`;
            return keyA.localeCompare(keyB);
        });
    }
    return ([...(externalCourseIds || [])]).sort().map(id => ({
        externalId: id,
        type: 'course',
        quantity: 1,
    }));
}

// سبد Paid فقط برای دوره/فصل محافظت می‌شود (جلوگیری از خرید تکراری)؛
// کالای فیزیکی را می‌شود دوباره خرید، پس سبد Paid آن نباید دوباره استفاده شود.
function protectedStatuses(canonicalItems) {
    const hasProduct = canonicalItems.some(item => item.type === 'product');
    return hasProduct ? ['AwaitingTopUp', 'UnderReview'] : ['AwaitingTopUp', 'Paid', 'UnderReview'];
}

// سبد بدون کالا نسخهٔ آدرس ندارد؛ تغییر آدرس کالای فیزیکی باید شناسهٔ تازه بسازد.
function normalizeAddressVersion(canonicalItems, addressVersion) {
    const hasProduct = canonicalItems.some(item => item.type === 'product');
    if (!hasProduct) return null;
    return typeof addressVersion === 'string' && addressVersion.trim() ? addressVersion.trim() : null;
}

function cartStorageKey(userId, canonicalItems, couponCode, addressVersion) {
    return `course-cart:${JSON.stringify([
        userId,
        canonicalItems,
        couponCode || null,
        normalizeAddressVersion(canonicalItems, addressVersion),
    ])}`;
}

// شناسه برای تکرار همان درخواست ثابت می‌ماند؛ مبلغ تنها از سرور خوانده می‌شود.
export function getExistingCourseCartId(userId, externalCourseIds, couponCode, revision = 0, items = null, addressVersion = null) {
    const canonicalItems = buildCartIdentityItems(items, externalCourseIds);
    const key = cartStorageKey(userId, canonicalItems, couponCode, addressVersion);
    const id = readStored(key);
    if (!id) return null;
    const status = readStored('course-cart-status:' + id);
    const sameRevision = (readStored('course-cart-revision:' + id) || '0') === String(revision);
    return protectedStatuses(canonicalItems).includes(status) || (sameRevision && status === 'Ready') ? id : null;
}

export function getCourseCartId(userId, externalCourseIds, couponCode, revision = 0, items = null, addressVersion = null) {
    const canonicalItems = buildCartIdentityItems(items, externalCourseIds);
    const key = cartStorageKey(userId, canonicalItems, couponCode, addressVersion);
    const previous = readStored(key);
    const protectedCart = previous && protectedStatuses(canonicalItems).includes(readStored('course-cart-status:' + previous));
    const sameRevision = !previous || (readStored('course-cart-revision:' + previous) || '0') === String(revision);
    const paidProductCart = previous && !protectedCart && readStored('course-cart-status:' + previous) === 'Paid';
    if (previous && !paidProductCart && (protectedCart || sameRevision)) {
        cartKeys.set(previous, key);
        cartOwners.set(previous, String(userId));
        return previous;
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    writeStored(key, id);
    cartKeys.set(id, key);
    cartOwners.set(id, String(userId));
    writeStored('course-cart-revision:' + id, String(revision));
    return id;
}

function rememberCart(body, data) {
    if (!body?.cartId || !data || typeof data !== 'object') return;
    const key = 'course-cart-expiry:' + body.cartId;
    if (data.status === 'Ready' && data.expiresAtUtc) writeStored(key, data.expiresAtUtc);
    else writeStored(key, null);
    writeStored('course-cart-status:' + body.cartId, data.status);
    const reservationId = normalizeNonEmptyUuid(data.reservationId);
    writeStored('course-cart-reservation:' + body.cartId, reservationId);
}

export function getStoredCourseCartReservationId(cartId) {
    if (!cartId) return null;
    return normalizeNonEmptyUuid(readStored('course-cart-reservation:' + cartId));
}

function activeKeyFor(userId) {
    return userId == null ? null : `course-cart-active:${userId}`;
}

function readActiveEntry(userId) {
    const activeKey = activeKeyFor(userId);
    if (!activeKey) return null;
    try { return JSON.parse(readStored(activeKey)); } catch { return null; }
}

export function rememberActiveCourseCart(userId, data, key = null) {
    if (!data?.cartId) return;
    rememberCart({ cartId: data.cartId }, data);
    const activeKey = activeKeyFor(userId);
    if (!activeKey) return;
    if (data.status === 'Preparing' || data.status === 'Ready' || data.status === 'AwaitingTopUp') {
        const resolvedKey = key ?? cartKeys.get(data.cartId) ?? readActiveEntry(userId)?.key ?? null;
        writeStored(activeKey, JSON.stringify({ cartId: data.cartId, key: resolvedKey }));
        return;
    }
    const existing = readActiveEntry(userId);
    if (existing?.cartId === data.cartId) {
        writeStored(activeKey, null);
    }
}

export function adoptActiveCourseCart(userId, data, items, couponCode, revision = 0, addressVersion = null) {
    if (userId == null || !data?.cartId) return;
    const canonicalItems = buildCartIdentityItems(items, null);
    const key = cartStorageKey(userId, canonicalItems, couponCode, addressVersion);
    writeStored(key, data.cartId);
    cartKeys.set(data.cartId, key);
    cartOwners.set(data.cartId, String(userId));
    writeStored('course-cart-revision:' + data.cartId, String(revision));
    rememberActiveCourseCart(userId, data, key);
}

export function hasActiveCourseCart(userId) {
    const entry = readActiveEntry(userId);
    if (!entry?.cartId) return false;
    const status = readStored('course-cart-status:' + entry.cartId);
    return !['AwaitingTopUp', 'Paid', 'Failed', 'Expired'].includes(status);
}

export async function getActiveCourseCart(jwt, signal = undefined, userId = null) {
    const data = await requestCart('/active', jwt, { signal });
    if (!data) {
        const activeKey = activeKeyFor(userId);
        if (activeKey) {
            const existing = readActiveEntry(userId);
            const status = existing?.cartId ? readStored('course-cart-status:' + existing.cartId) : null;
            if (!status || status === 'Preparing' || status === 'Ready') {
                writeStored(activeKey, null);
            }
        }
        return null;
    }
    rememberActiveCourseCart(userId, data);
    return data;
}

export async function cancelCourseCart(cartId, jwt, userId = null) {
    if (!cartId || !jwt) return null;
    const data = await requestCart(`/${encodeURIComponent(cartId)}/cancel`, jwt, { method: 'POST' });
    if (data) {
        rememberActiveCourseCart(userId ?? cartOwners.get(cartId) ?? null, data);
    }
    return data;
}

export async function cancelActiveCourseCart(userId, jwt) {
    if (userId == null || !jwt) return null;
    const previous = readActiveEntry(userId);
    if (!previous?.cartId) return null;
    const status = readStored('course-cart-status:' + previous.cartId);
    if (['AwaitingTopUp', 'Paid', 'Failed', 'Expired'].includes(status)) return null;
    try {
        return await cancelCourseCart(previous.cartId, jwt, userId);
    } catch (error) {
        if (error?.code === 'CART_NOT_FOUND') {
            writeStored(activeKeyFor(userId), null);
            return null;
        }
        throw error;
    }
}

function buildCartInvalidError(message) {
    const error = new Error(message);
    error.status = 400;
    error.code = 'CART_INVALID';
    return error;
}

// لغو مصرف‌کننده فقط پاسخ همان صفحه را کنار می‌گذارد؛ درخواست مشترک رزرو قطع نمی‌شود.
export function prepareCourseCart(body, jwt, signal) {
    const canonicalItems = buildCartIdentityItems(body.items, body.externalCourseIds);
    let replaceTarget = null;
    if (body.replaceTarget != null) {
        const parsedTarget = parseReplaceTarget(body.replaceTarget);
        if (parsedTarget.error) {
            return Promise.reject(buildCartInvalidError(parsedTarget.error));
        }
        replaceTarget = parsedTarget.value;
    }
    let expectedReservationId = null;
    if (body.expectedReservationId != null) {
        if (!isNonEmptyUuid(body.expectedReservationId)) {
            return Promise.reject(buildCartInvalidError('نسخه رزرو معتبر نیست.'));
        }
        expectedReservationId = body.expectedReservationId.trim();
    }
    const requestKey = JSON.stringify([
        jwt,
        body.cartId,
        canonicalItems,
        body.couponCode,
        expectedReservationId,
        replaceTarget,
    ]);
    let pending = preparations.get(requestKey);
    if (!pending) {
        const userId = cartOwners.get(body.cartId);
        const queueKey = userId === undefined ? jwt : userId;
        pending = (preparationQueues.get(queueKey) || Promise.resolve()).catch(() => {}).then(async () => {
            // جایگزینی خرید فعال قبلی بدون لغو دستی و فقط از طریق replaceTarget روی /checkout انجام می‌شود.
            const activeKey = userId === undefined ? null : `course-cart-active:${userId}`;
            if (activeKey) writeStored(activeKey, JSON.stringify({ cartId: body.cartId, key: cartKeys.get(body.cartId) }));
            // بای‌مانی فقط اقلام تایپ‌دار می‌پذیرد (BND-09)؛ externalCourseIds فقط برای شناسهٔ محلی سبد است.
            const checkoutBody = {
                cartId: body.cartId,
                items: canonicalItems,
                couponCode: body.couponCode,
                ...(expectedReservationId ? { expectedReservationId } : {}),
                ...(replaceTarget ? { replaceTarget } : {}),
            };
            const data = await requestCart('/checkout', jwt, { method: 'POST', body: checkoutBody });
            rememberActiveCourseCart(userId, data, cartKeys.get(body.cartId));
            return data;
        });
        preparations.set(requestKey, pending);
        preparationQueues.set(queueKey, pending);
        const cleanup = () => {
            if (preparations.get(requestKey) === pending) preparations.delete(requestKey);
            if (preparationQueues.get(queueKey) === pending) preparationQueues.delete(queueKey);
        };
        pending.then(cleanup, cleanup);
    }
    return pending.then(data => {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        return data;
    });
}
export async function getCourseCart(cartId, jwt, signal) {
    const data = await requestCart(`/${encodeURIComponent(cartId)}`, jwt, { signal });
    rememberCart({ cartId }, data);
    return data;
}
function cartPaymentQuoteQuery(quote) {
    if (quote == null) return '';
    const { expectedReservationId, expectedTotalInNoor } = quote;
    if (!isNonEmptyUuid(expectedReservationId) || !Number.isSafeInteger(expectedTotalInNoor) || expectedTotalInNoor < 0) {
        const error = new Error('مبلغ یا نسخه رزرو معتبر نیست. مبلغ سبد را دوباره بررسی کنید.');
        error.code = 'CART_STALE_QUOTE';
        error.status = 409;
        throw error;
    }
    return '?' + new URLSearchParams({ expectedReservationId, expectedTotalInNoor }).toString();
}
export async function purchaseCourseCart(cartId, jwt, signal, quote) {
    const data = await requestCart(`/${encodeURIComponent(cartId)}/purchase${cartPaymentQuoteQuery(quote)}`, jwt, { method: 'POST', signal });
    rememberCart({ cartId }, data);
    return data;
}
export async function topUpCourseCart(cartId, jwt, quote) {
    const data = await requestCart(`/${encodeURIComponent(cartId)}/topup${cartPaymentQuoteQuery(quote)}`, jwt, { method: 'POST' });
    writeStored('course-cart-status:' + cartId, 'AwaitingTopUp');
    return data;
}
