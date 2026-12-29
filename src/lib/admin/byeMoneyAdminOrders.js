/**
 * @file src/lib/admin/byeMoneyAdminOrders.js
 * @description دادهٔ صفحهٔ «سفارش‌ها» (فقط بای‌مانی) در پنل ادمین — ADMIN-ORDERS-REDESIGN
 *
 * فقط از APIهای موجود می‌خواند (GET /api/admin/orders (بای‌مانی)، جزئیات سفارش و فهرست برگشت موجودی)
 * و هیچ منطق مالی یا تغییر وضعیتی ندارد. API در هر فراخوانی فقط یک financialStatus/deliveryStatus
 * می‌پذیرد؛ تب‌های چندوضعیتی با چند فراخوانی ترتیبی صفحه‌بندی می‌شوند.
 *
 * تب «نیاز به اقدام» = سفارش‌هایی که موجودی لغوشان برنگشته + سفارش‌های پرداخت‌شده‌ای که هنوز کالایی
 * «ارسال‌نشده» دارند. مورد دوم با پارامتر سروری awaitingShipment=true خوانده می‌شود (SHIP-TRACKING)؛
 * هیچ اسکن صفحه‌به‌صفحه یا خواندن جزئیات تک‌تک سفارش‌ها لازم نیست و شمارنده همان totalCount سرور است.
 * سقف ACTION_PAGE_SIZE فقط برای حجم پاسخ است؛ بیشتر از آن با truncated اعلام می‌شود.
 */

import {
    getAdminCourseOrders,
    getAdminCourseOrderCounts,
    getAdminCourseOrderDetails,
    getPendingPhysicalRestocks,
    CourseOrderId,
} from '../byeMoneyApi';
import { BYEMONEY_API_URL } from '../byeMoneySync';
import { lookupPeople } from '../courseOrderSettlementRoute';
import { mapByeMoneyOrderRow } from './orderTracking';
import { carrierReturnStatusOf, carrierAlertStatusOf, closedParcelRefundStatusOf, shortOrderNumber } from './orderDisplay';

export const ORDER_TABS = ['action', 'in_transit', 'all', 'paid', 'pending', 'canceled'];
export const DEFAULT_TAB = 'action';

/** فیلترهای API برای هر تب (به ترتیب نمایش). تب action جداگانه ساخته می‌شود. */
const TAB_FILTERS = {
    in_transit: [{ inTransit: true }],
    all: [{}],
    paid: [{ financialStatus: 'Paid' }],
    pending: [{ financialStatus: 'Processing' }, { financialStatus: 'AwaitingPayment' }, { financialStatus: 'RequiresReview' }],
    canceled: [{ financialStatus: 'Failed' }, { financialStatus: 'Expired' }],
};

const ACTION_CANDIDATE_FILTERS = [{ awaitingShipment: true }];
export const ACTION_PAGE_SIZE = 100;
const DETAIL_CONCURRENCY = 8;
const SHIPPED_STATES = new Set(['Shipped', 'Delivered', 'Cancelled']);

export function normalizeTab(tab) {
    return ORDER_TABS.includes(tab) ? tab : DEFAULT_TAB;
}

/** ورودی query string → فیلترهای معتبر صفحه */
export function readOrderFilters(source) {
    const get = (k) => (typeof source?.get === 'function' ? source.get(k) : source?.[k]);
    const one = (v) => (Array.isArray(v) ? v[0] : v);
    const q = String(one(get('q')) || '').trim().slice(0, 100);
    const orderSearch = String(one(get('orderSearch')) || '').trim().slice(0, 100);
    const origin = String(one(get('origin')) || '').trim().slice(0, 50);
    return {
        tab: normalizeTab(one(get('tab'))),
        q: q || orderSearch,
        orderSearch: orderSearch || undefined,
        origin: origin || null,
        view: one(get('view')) === 'restock' ? 'restock' : null,
    };
}

/** تشخیص جستجوی صریح شناسه/کد سفارش (با پشتیبانی از ارقام فارسی و پیشوند ۲+ کاراکتری #) */
export function isExplicitOrderSearch(q) {
    const s = String(q || '')
        .trim()
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    if (!s) return false;
    if (/^(cart|topup|purchase):/i.test(s)) return true;
    if (/^#[0-9a-f-]{2,36}$/i.test(s)) return true;
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return true;
    if (/^(?=.*[a-f])(?=.*\d)[0-9a-f]{6,8}$/i.test(s)) return true;
    return false;
}

function matchesOrderSearch(orderId, orderSearch) {
    if (!orderSearch) return true;
    const needle = String(orderSearch).trim().replace(/^#/, '').toLowerCase();
    if (!needle) return true;
    const id = String(orderId || '').toLowerCase();
    const short = shortOrderNumber(orderId).toLowerCase();
    return id === needle || id.endsWith(`:${needle}`) || short.startsWith(needle) || id.includes(needle);
}

// ── کمک‌کارها ───────────────────────────────────────────────────────────────

async function mapLimit(list, limit, fn) {
    const out = new Array(list.length);
    let next = 0;
    async function worker() {
        while (next < list.length) {
            const i = next++;
            out[i] = await fn(list[i], i);
        }
    }
    await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
    return out;
}

async function fetchPage(jwt, filter, page, pageSize, search, orderSearch, shippingOriginId) {
    const res = await getAdminCourseOrders({
        jwt,
        page,
        pageSize,
        search: search || undefined,
        orderSearch: orderSearch || undefined,
        shippingOriginId: shippingOriginId || undefined,
        ...filter,
    });
    if (res.success && res.data) {
        return { items: res.data.items || [], totalCount: res.data.totalCount || 0 };
    }
    return { items: [], totalCount: 0, error: res.error || 'خطا در دریافت سفارش‌های سامانه مالی', forbidden: Boolean(res.forbidden) };
}

/** بازهٔ [localStart, localStart+take) از یک فیلتر؛ با pageSize ثابت حداکثر دو صفحه */
async function fetchSlice(jwt, filter, localStart, take, pageSize, search, orderSearch, shippingOriginId) {
    const firstPage = Math.floor(localStart / pageSize) + 1;
    const lastPage = Math.floor((localStart + take - 1) / pageSize) + 1;
    const first = await fetchPage(jwt, filter, firstPage, pageSize, search, orderSearch, shippingOriginId);
    let items = first.items;
    let error = first.error;
    if (!error && lastPage > firstPage) {
        const second = await fetchPage(jwt, filter, lastPage, pageSize, search, orderSearch, shippingOriginId);
        items = [...items, ...second.items];
        error = second.error;
    }
    const offset = localStart - (firstPage - 1) * pageSize;
    return { items: items.slice(offset, offset + take), error };
}

/** صفحه‌بندی متوالی روی چند فیلتر (ترتیب فیلترها حفظ می‌شود) */
async function fetchFiltered(jwt, filters, { start, limit, search, orderSearch, shippingOriginId }) {
    const probes = await Promise.all(filters.map((f) => fetchPage(jwt, f, 1, 1, search, orderSearch, shippingOriginId)));
    const forbidden = probes.some((p) => p.forbidden);
    let warning = probes.some((p) => p.error);
    const totals = probes.map((p) => p.totalCount);
    const totalCount = totals.reduce((a, b) => a + b, 0);

    const items = [];
    let cursor = start;
    let remaining = limit;
    let base = 0;
    for (let i = 0; i < filters.length; i++) {
        if (remaining > 0 && cursor < base + totals[i]) {
            const localStart = cursor - base;
            const take = Math.min(remaining, totals[i] - localStart);
            const r = await fetchSlice(jwt, filters[i], localStart, take, limit, search, orderSearch, shippingOriginId);
            if (r.error) warning = true;
            items.push(...r.items);
            cursor += r.items.length;
            remaining -= r.items.length;
        }
        base += totals[i];
    }
    return { items, totalCount, warning, forbidden };
}

/** آیا سفارش هنوز کالای ارسال‌نشده (و لغونشده) دارد؟ */
export function hasUnshippedItems(order) {
    return (order?.items || []).some((i) => {
        if (String(i?.itemType || '').toLowerCase() !== 'product') return false;
        const qty = Number(i.quantity) > 0 ? Number(i.quantity) : 1;
        if ((Number(i.cancelledQuantity) || 0) >= qty) return false;
        return !SHIPPED_STATES.has(i.physicalDeliveryStatus);
    });
}

/** جزئیات سفارش ادمین → همان شکل ردیف فهرست */
function rowFromDetails(details) {
    const o = details.order || {};
    const refunded = (o.items || []).reduce(
        (s, i) => s + (Number(i.refundedRegularInNoor) || 0) + (Number(i.refundedGiftInNoor) || 0),
        0
    );
    return {
        orderId: o.orderId,
        sourceType: o.sourceType,
        cartId: o.cartId ?? null,
        sharedCheckout: o.sharedCheckout ?? null,
        shippingOriginId: o.shippingOriginId ?? null,
        shippingOriginLabel: o.shippingOriginLabel ?? null,
        createdAtUtc: o.createdAtUtc,
        updatedAtUtc: o.updatedAtUtc,
        financialStatus: o.financialStatus,
        deliveryStatus: o.deliveryStatus,
        needsShipment: typeof o.needsShipment === 'boolean' ? o.needsShipment : (o.financialStatus === 'Paid' && hasUnshippedItems(o)),
        finalAmountInNoor: o.finalAmountInNoor ?? null,
        itemCount: o.itemCount ?? (o.items || []).length,
        topUpAttemptCount: (o.topUps || []).length,
        buyerExternalUserId: details.buyerExternalUserId,
        buyerDisplayName: details.buyerDisplayName,
        refundedAmountInNoor: refunded,
        carrierReturnStatus: carrierReturnStatusOf(o.items),
        carrierAlertStatus: carrierAlertStatusOf(o.items),
        closedParcelRefundStatus: closedParcelRefundStatusOf(o.items),
    };
}

/** سفارش‌هایی که برگشت موجودی لغوشان رها شده (BND-05) */
async function getRestockOrderIds(jwt) {
    const res = await getPendingPhysicalRestocks({ jwt });
    if (!res.success) return { ids: [], error: res.forbidden ? null : res.error };
    const ids = [...new Set((res.data || []).filter((r) => r.abandoned).map((r) => CourseOrderId.for('Cart', r.cartId)))];
    return { ids, error: null };
}

async function getRestockRows(jwt, ids) {
    const rows = await mapLimit(ids, DETAIL_CONCURRENCY, async (orderId) => {
        const res = await getAdminCourseOrderDetails({ jwt, orderId });
        return res.success && res.data?.order ? { ...rowFromDetails(res.data), restockPending: true } : null;
    });
    return { rows: rows.filter(Boolean), warning: rows.some((r) => !r) };
}

/** سفارش‌های Paid با قلم کالای ارسال‌نشده؛ فیلتر در سرور اعمال می‌شود و شمارنده واقعی است */
async function getAwaitingShipmentRows(jwt, search, orderSearch, shippingOriginId) {
    const { items, totalCount, error, forbidden } = await fetchPage(
        jwt, ACTION_CANDIDATE_FILTERS[0], 1, ACTION_PAGE_SIZE, search, orderSearch, shippingOriginId);
    return {
        rows: items.map((row) => ({ ...row, needsShipment: row.needsShipment ?? true })),
        warning: Boolean(error),
        truncated: totalCount > items.length,
        forbidden,
    };
}

/** سفارش‌های دارای برگشتی/هشدار پستیِ تعیین‌تکلیف‌نشده یا قلم بسته‌شده بدون تسویه با برگشت نور ثبت‌نشده */
async function getCarrierActionRows(jwt, search, orderSearch, shippingOriginId) {
    const { items, totalCount, error, forbidden } = await fetchPage(
        jwt, { needsCarrierAction: true }, 1, ACTION_PAGE_SIZE, search, orderSearch, shippingOriginId);
    return {
        rows: items.map((row) => ({ ...row, needsCarrierAction: true })),
        warning: Boolean(error),
        truncated: totalCount > items.length,
        forbidden,
    };
}

const CLOSED_REFUND_PRIORITY = { NotRefunded: 3, ManualReview: 2, Refunded: 1, None: 0 };

function pickCarrierStatus(a, b) {
    if (a === 'PendingReview' || b === 'PendingReview') return 'PendingReview';
    if (a && a !== 'None') return a;
    if (b && b !== 'None') return b;
    return 'None';
}

function pickClosedRefundStatus(a, b) {
    const sa = a || 'None';
    const sb = b || 'None';
    return (CLOSED_REFUND_PRIORITY[sa] ?? 0) >= (CLOSED_REFUND_PRIORITY[sb] ?? 0) ? sa : sb;
}

function mergeActionRows(...lists) {
    const byId = new Map();
    for (const list of lists) {
        for (const r of list || []) {
            if (!r?.orderId) continue;
            const prev = byId.get(r.orderId);
            if (!prev) {
                byId.set(r.orderId, { ...r });
                continue;
            }
            byId.set(r.orderId, {
                ...prev,
                ...r,
                needsShipment: Boolean(prev.needsShipment || r.needsShipment),
                needsCarrierAction: Boolean(prev.needsCarrierAction || r.needsCarrierAction),
                restockPending: Boolean(prev.restockPending || r.restockPending),
                carrierReturnStatus: pickCarrierStatus(prev.carrierReturnStatus, r.carrierReturnStatus),
                carrierAlertStatus: pickCarrierStatus(prev.carrierAlertStatus, r.carrierAlertStatus),
                closedParcelRefundStatus: pickClosedRefundStatus(prev.closedParcelRefundStatus, r.closedParcelRefundStatus),
            });
        }
    }
    return [...byId.values()].sort((a, b) => new Date(b.createdAtUtc || 0) - new Date(a.createdAtUtc || 0));
}

function filterLocalRestockRows(rows, { search, orderSearch, shippingOriginId, people }) {
    let result = rows;
    if (shippingOriginId) {
        const target = String(shippingOriginId).trim().toLowerCase();
        result = result.filter((r) => String(r.shippingOriginId || '').trim().toLowerCase() === target);
    }
    if (orderSearch) {
        return result.filter((r) => matchesOrderSearch(r.orderId, orderSearch));
    }
    if (!search) return result;
    if (isExplicitOrderSearch(search)) {
        return result.filter((r) => matchesOrderSearch(r.orderId, search));
    }
    const norm = (v) =>
        String(v || '')
            .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
            .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
            .replace(/ي/g, 'ی')
            .replace(/ك/g, 'ک')
            .trim()
            .toLowerCase();
    const needle = norm(search);
    const digits = needle.replace(/[\s-]/g, '');
    return result.filter((r) => {
        const person = people?.get(r.buyerExternalUserId);
        const name = norm(person?.name || r.buyerDisplayName);
        const phone = norm(person?.phone).replace(/[\s-]/g, '');
        return name.includes(needle) || (digits && phone.includes(digits)) || matchesOrderSearch(r.orderId, search);
    });
}

async function getActionRows(jwt, restockIds, { search, orderSearch, shippingOriginId }) {
    const [restock, awaiting, carrierAction] = await Promise.all([
        getRestockRows(jwt, restockIds),
        getAwaitingShipmentRows(jwt, search, orderSearch, shippingOriginId),
        getCarrierActionRows(jwt, search, orderSearch, shippingOriginId),
    ]);
    let restockRows = restock.rows;
    if (search || orderSearch || shippingOriginId) {
        let people = new Map();
        if (search && !orderSearch && !isExplicitOrderSearch(search) && restockRows.length > 0) {
            try {
                people = await lookupPeople(jwt, restockRows.map((r) => r.buyerExternalUserId));
            } catch {
                // نبود نام استرپی مانع ادامه نیست
            }
        }
        restockRows = filterLocalRestockRows(restockRows, { search, orderSearch, shippingOriginId, people });
    }
    const rows = mergeActionRows(restockRows, awaiting.rows, carrierAction.rows);
    return {
        rows,
        warning: restock.warning || awaiting.warning || carrierAction.warning,
        truncated: awaiting.truncated || carrierAction.truncated,
        forbidden: awaiting.forbidden || carrierAction.forbidden,
    };
}

async function withPeople(jwt, rows) {
    let people = new Map();
    try {
        people = await lookupPeople(jwt, rows.map((r) => r.buyerExternalUserId));
    } catch {
        // نبود نام استرپی مانع نمایش سفارش نیست
    }
    return rows.map((r) => {
        const row = mapByeMoneyOrderRow(r);
        const person = people.get(r.buyerExternalUserId);
        return {
            ...row,
            needsShipment: typeof r.needsShipment === 'boolean' ? r.needsShipment : Boolean(row.needsShipment),
            needsCarrierAction: Boolean(r.needsCarrierAction),
            restockPending: Boolean(r.restockPending),
            closedParcelRefundStatus: row.closedParcelRefundStatus || r.closedParcelRefundStatus || 'None',
            buyerName: person?.name || r.buyerDisplayName || null,
            buyerPhone: person?.phone || null,
        };
    });
}

// ── API عمومی ماژول ───────────────────────────────────────────────────────

/**
 * فهرست سفارش‌های یک تب.
 * @returns {Promise<{ orders: object[], total: number, hasMore: boolean, warning: boolean,
 *   truncated: boolean, forbidden: boolean, restockIds: string[], restockError: string|null }>}
 */
export async function getByeMoneyAdminOrders(jwt, { tab, q, orderSearch: explicitOrderSearch, origin, view, start = 0, limit = 20 } = {}) {
    const empty = { orders: [], total: 0, hasMore: false, warning: false, truncated: false, forbidden: false };
    const search = !explicitOrderSearch && String(q || '').trim() ? String(q).trim() : undefined;
    const orderSearch = explicitOrderSearch || undefined;
    const shippingOriginId = String(origin || '').trim() || undefined;
    const restock = await getRestockOrderIds(jwt);
    const base = { restockIds: restock.ids, restockError: restock.error };

    if (view === 'restock') {
        const r = await getRestockRows(jwt, restock.ids);
        let rows = r.rows;
        if (search || orderSearch || shippingOriginId) {
            const enriched = await withPeople(jwt, rows);
            const people = new Map(enriched.map((o) => [o.buyerExternalUserId, { name: o.buyerName, phone: o.buyerPhone }]));
            rows = filterLocalRestockRows(rows, { search, orderSearch, shippingOriginId, people });
        }
        const sliced = rows.slice(start, start + limit);
        return {
            ...empty,
            ...base,
            orders: await withPeople(jwt, sliced),
            total: rows.length,
            hasMore: start + sliced.length < rows.length && sliced.length > 0,
            warning: r.warning,
        };
    }

    if (normalizeTab(tab) === 'action') {
        const r = await getActionRows(jwt, restock.ids, { search, orderSearch, shippingOriginId });
        const sliced = r.rows.slice(start, start + limit);
        return {
            ...empty,
            ...base,
            orders: await withPeople(jwt, sliced),
            total: r.rows.length,
            hasMore: start + sliced.length < r.rows.length && sliced.length > 0,
            warning: r.warning,
            truncated: r.truncated,
            forbidden: r.forbidden,
        };
    }

    const filters = TAB_FILTERS[normalizeTab(tab)];
    const r = await fetchFiltered(jwt, filters, { start, limit, search, orderSearch, shippingOriginId });
    return {
        ...empty,
        ...base,
        orders: await withPeople(jwt, r.items),
        total: r.totalCount,
        hasMore: start + r.items.length < r.totalCount && r.items.length > 0,
        warning: r.warning,
        forbidden: r.forbidden,
    };
}

/** شمارندهٔ تب‌ها از اندپوینت تجمیعی بای‌مانی (GET /api/admin/orders/counts). */
export async function getByeMoneyOrderCounts(jwt, { q, orderSearch: explicitOrderSearch, origin, actionCount } = {}) {
    const search = !explicitOrderSearch && String(q || '').trim() ? String(q).trim() : undefined;
    const orderSearch = explicitOrderSearch || undefined;
    const shippingOriginId = String(origin || '').trim() || undefined;
    const res = await getAdminCourseOrderCounts({ jwt, search, orderSearch, shippingOriginId });
    if (!res.success || !res.data) {
        return {
            action: actionCount !== undefined ? actionCount : null,
            in_transit: null,
            all: null,
            paid: null,
            pending: null,
            canceled: null,
        };
    }
    const d = res.data;
    return {
        action: actionCount !== undefined ? actionCount : (d.action ?? null),
        in_transit: d.inTransit ?? null,
        all: d.all ?? null,
        paid: d.paid ?? null,
        pending: d.pending ?? null,
        canceled: d.canceled ?? null,
    };
}

/**
 * محدودهٔ دسترسی منطقه‌ای کاربر جاری در صفحهٔ سفارش‌ها (REGION-04).
 * اگر خطا رخ دهد یا کاربر نامحدود باشد، null برمی‌گرداند تا مدیر کل دچار مسدودی کاذب نشود.
 */
export async function getByeMoneyOrderAccessScope(jwt) {
    if (!jwt || !BYEMONEY_API_URL) return null;
    try {
        const res = await fetch(`${BYEMONEY_API_URL}/api/admin/orders/access-scope`, {
            headers: { Authorization: `Bearer ${jwt}` },
            cache: 'no-store',
        });
        if (!res.ok) return null;
        const data = await res.json();
        return {
            isRestricted: Boolean(data?.isRestricted),
            allowedRegionIds: Array.isArray(data?.allowedRegionIds) ? data.allowedRegionIds : [],
            allowedRegionCodes: Array.isArray(data?.allowedRegionCodes) ? data.allowedRegionCodes : [],
        };
    } catch {
        return null;
    }
}
